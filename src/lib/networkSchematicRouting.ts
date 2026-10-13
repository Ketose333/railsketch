import type { NetworkPath, NetworkStop } from './networkSchematic'
import type { Rect } from './routeImage'

export type NetworkPoint = { x: number; y: number }
export type NetworkEdge = { routeId: string; color: string; sourceId: string; targetId: string; points: NetworkPoint[]; lineWidth: number; kind: 'direct' | 'simple' | 'channel' }
export type NetworkRoutingGrid = { area: Rect; columns: number; rows: number; inset: number }

const EPSILON = 1e-7
const samePoint = (a: NetworkPoint, b: NetworkPoint) => Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON
const expand = (box: Rect, padding: number): Rect => ({ x: box.x - padding, y: box.y - padding, width: box.width + padding * 2, height: box.height + padding * 2 })

/** 선 두께를 포함한 사각형 접촉 검사. 대각선도 같은 검사로 확인한다. */
export function networkSegmentIntersectsRect(a: NetworkPoint, b: NetworkPoint, box: Rect, padding = 0): boolean {
  const obstacle = expand(box, padding)
  if (Math.abs(a.y - b.y) < EPSILON) return a.y >= obstacle.y && a.y <= obstacle.y + obstacle.height && Math.max(a.x, b.x) >= obstacle.x && Math.min(a.x, b.x) <= obstacle.x + obstacle.width
  if (Math.abs(a.x - b.x) < EPSILON) return a.x >= obstacle.x && a.x <= obstacle.x + obstacle.width && Math.max(a.y, b.y) >= obstacle.y && Math.min(a.y, b.y) <= obstacle.y + obstacle.height
  // 비직교 선분이 들어와도 접촉을 놓치지 않는다.
  let low = 0, high = 1
  for (const [start, delta, min, max] of [[a.x, b.x - a.x, obstacle.x, obstacle.x + obstacle.width], [a.y, b.y - a.y, obstacle.y, obstacle.y + obstacle.height]]) {
    if (Math.abs(delta) < EPSILON) { if (start < min || start > max) return false; continue }
    const first = (min - start) / delta, last = (max - start) / delta
    low = Math.max(low, Math.min(first, last)); high = Math.min(high, Math.max(first, last))
    if (low > high) return false
  }
  return true
}

export function networkSegmentCircleDistance(a: NetworkPoint, b: NetworkPoint, center: NetworkPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y, lengthSquared = dx * dx + dy * dy
  const t = lengthSquared ? Math.max(0, Math.min(1, ((center.x - a.x) * dx + (center.y - a.y) * dy) / lengthSquared)) : 0
  return Math.hypot(center.x - a.x - dx * t, center.y - a.y - dy * t)
}

/** 역 원은 양 끝 역만 통과할 수 있고, 역명과 환승 배지는 소속과 관계없이 피한다. */
export function networkEdgeAvoidsStops(points: readonly NetworkPoint[], sourceId: string, targetId: string, nodes: readonly NetworkStop[], radius: number, clearance: number): boolean {
  const outerRadius = radius + Math.max(2, radius * .2) + Math.max(2, radius * .3) / 2
  for (let index = 1; index < points.length; index++) {
    const a = points[index - 1], b = points[index]
    for (const node of nodes) {
      if (node.id !== sourceId && node.id !== targetId && networkSegmentCircleDistance(a, b, node) <= outerRadius + clearance) return false
      if (networkSegmentIntersectsRect(a, b, node.label, clearance + 3)) return false
      if (node.badges.some(badge => networkSegmentIntersectsRect(a, b, badge.box, clearance + 1))) return false
    }
  }
  return true
}

function compress(points: NetworkPoint[]): NetworkPoint[] {
  const result: NetworkPoint[] = []
  for (const point of points) {
    if (result.length && samePoint(result[result.length - 1], point)) continue
    while (result.length > 1) {
      const a = result[result.length - 2], b = result[result.length - 1]
      const collinear = Math.abs((b.x - a.x) * (point.y - b.y) - (b.y - a.y) * (point.x - b.x)) < EPSILON
      const between = b.x >= Math.min(a.x, point.x) - EPSILON && b.x <= Math.max(a.x, point.x) + EPSILON && b.y >= Math.min(a.y, point.y) - EPSILON && b.y <= Math.max(a.y, point.y) + EPSILON
      if (!collinear || !between) break
      result.pop()
    }
    result.push(point)
  }
  return result
}

function pathCost(points: NetworkPoint[], turnPenalty: number): number {
  return points.slice(1).reduce((length, point, index) => length + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0) + Math.max(0, points.length - 2) * turnPenalty
}

/** 역 사이의 연결은 0·45·90도와 적은 꺾임을 먼저 시도한다. 거리 축척은 표현하지 않는다. */
function simplePaths(a: NetworkStop, b: NetworkStop, grid: NetworkRoutingGrid, radius: number, lineWidth: number): { points: NetworkPoint[]; kind: 'direct' | 'simple' }[] {
  if (a.id === b.id) return []
  const dx = b.x - a.x, dy = b.y - a.y, x = Math.abs(dx), y = Math.abs(dy), sx = Math.sign(dx), sy = Math.sign(dy)
  const candidates: { points: NetworkPoint[]; kind: 'direct' | 'simple' }[] = []
  const add = (points: NetworkPoint[], kind: 'direct' | 'simple' = 'simple') => candidates.push({ points: compress(points.map(point => ({ x: point.x, y: point.y }))), kind })
  if (x < EPSILON || y < EPSILON || Math.abs(x - y) < EPSILON) add([a, b], 'direct')
  add([a, { x: b.x, y: a.y }, b])
  add([a, { x: a.x, y: b.y }, b])
  if (x >= y) {
    add([a, { x: a.x + sx * (x - y), y: a.y }, b])
    add([a, { x: a.x + sx * y, y: b.y }, b])
  } else {
    add([a, { x: a.x, y: a.y + sy * (y - x) }, b])
    add([a, { x: b.x, y: a.y + sy * x }, b])
  }
  const halfDiagonal = Math.min(x, y) / 2
  if (halfDiagonal > EPSILON) add([a, { x: a.x + sx * halfDiagonal, y: a.y + sy * halfDiagonal }, { x: b.x - sx * halfDiagonal, y: b.y - sy * halfDiagonal }, b])
  for (const distance of [Math.max(radius * 2 + lineWidth, grid.inset), Math.min(a.cell.width, b.cell.width, a.cell.height, b.cell.height) * .22]) {
    for (const side of [-1, 1]) {
      if (y < EPSILON && x >= distance * 2) add([a, { x: a.x + sx * distance, y: a.y + side * distance }, { x: b.x - sx * distance, y: b.y + side * distance }, b])
      if (x < EPSILON && y >= distance * 2) add([a, { x: a.x + side * distance, y: a.y + sy * distance }, { x: b.x + side * distance, y: b.y - sy * distance }, b])
    }
  }
  return candidates
}

/** 칸 경계로 된 열린 직교 그래프. 역에서는 좌우로만 접근해 아래의 역명·배지를 피한다. */
function channelPaths(a: NetworkStop, b: NetworkStop, grid: NetworkRoutingGrid): NetworkPoint[][] {
  const { area, columns, rows, inset } = grid
  const xs = Array.from({ length: columns + 1 }, (_, index) => area.x + (index === 0 ? inset : index === columns ? area.width - inset : area.width * index / columns))
  const ys = Array.from({ length: rows + 1 }, (_, index) => area.y + (index === 0 ? inset : index === rows ? area.height - inset : area.height * index / rows))
  const cell = (node: NetworkStop) => ({ column: Math.round((node.cell.x - area.x) * columns / area.width), row: Math.round((node.cell.y - area.y) * rows / area.height) })
  const source = cell(a), target = cell(b)
  const candidates: NetworkPoint[][] = []
  for (const sourceColumn of [source.column, source.column + 1]) for (const sourceRow of [source.row, source.row + 1]) {
    for (const targetColumn of [target.column, target.column + 1]) for (const targetRow of [target.row, target.row + 1]) {
      if (a.id === b.id && (sourceColumn === targetColumn || sourceRow !== source.row || targetRow !== source.row)) continue
      const first = { x: xs[sourceColumn], y: ys[sourceRow] }, last = { x: xs[targetColumn], y: ys[targetRow] }
      for (const corner of [{ x: last.x, y: first.y }, { x: first.x, y: last.y }]) {
        candidates.push(compress([a, { x: first.x, y: a.y }, first, corner, last, { x: last.x, y: b.y }, b].map(point => ({ x: point.x, y: point.y }))))
      }
    }
  }
  return candidates
}

/** 모든 경로에 일정한 색상 차선을 배정해 같은 채널을 써도 서로를 덮지 않게 한다. */
function shiftLane(points: NetworkPoint[], offset: number): NetworkPoint[] | null {
  if (Math.abs(offset) < EPSILON) return points
  const first = points[0], last = points[points.length - 1]
  const segments = points.slice(1).map((point, index) => {
    const dx = point.x - points[index].x, dy = point.y - points[index].y, length = Math.hypot(dx, dy)
    return { dx: dx / length, dy: dy / length, nx: -dy / length * offset, ny: dx / length * offset }
  })
  const shifted: NetworkPoint[] = [first, { x: first.x + segments[0].nx, y: first.y + segments[0].ny }]
  for (let index = 1; index < points.length - 1; index++) {
    const previous = segments[index - 1], next = segments[index], point = points[index]
    const cross = previous.dx * next.dy - previous.dy * next.dx
    if (Math.abs(cross) < EPSILON) {
      if (previous.dx * next.dx + previous.dy * next.dy < 0) return null
      shifted.push({ x: point.x + previous.nx, y: point.y + previous.ny })
    } else {
      const t = ((next.nx - previous.nx) * next.dy - (next.ny - previous.ny) * next.dx) / cross
      shifted.push({ x: point.x + previous.nx + previous.dx * t, y: point.y + previous.ny + previous.dy * t })
    }
  }
  const end = segments[segments.length - 1]
  shifted.push({ x: last.x + end.nx, y: last.y + end.ny }, last)
  return compress(shifted)
}

/** 공유 구간은 방향과 무관하게 같은 채널을 쓰되 각 노선색의 차선을 유지한다. */
export function routeNetworkEdges(nodes: readonly NetworkStop[], paths: readonly NetworkPath[], grid: NetworkRoutingGrid, radius: number, lineWidth: number): NetworkEdge[] {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const offsets = new Map(paths.map((path, index) => [path.id, (index - (paths.length - 1) / 2) * lineWidth * 1.35]))
  const clearance = lineWidth / 2 + 2
  const basePaths = new Map<string, { points: NetworkPoint[]; kind: NetworkEdge['kind'] }>()
  const result: NetworkEdge[] = []
  const inside = (points: readonly NetworkPoint[], padding: number) => points.every(point => point.x >= grid.area.x + padding && point.y >= grid.area.y + padding && point.x <= grid.area.x + grid.area.width - padding && point.y <= grid.area.y + grid.area.height - padding)
  for (const path of paths) for (let index = 1; index < path.nodeIds.length; index++) {
    const sourceId = path.nodeIds[index - 1], targetId = path.nodeIds[index]
    const ids = [sourceId, targetId].sort(), key = JSON.stringify(ids)
    let base = basePaths.get(key)
    if (!base) {
      const a = byId.get(ids[0])!, b = byId.get(ids[1])!
      const safe = (candidate: { points: NetworkPoint[]; kind: NetworkEdge['kind'] }) => candidate.points.length >= 2 && [...offsets.values()].every(offset => {
        const points = shiftLane(candidate.points, offset)
        return points && inside(points, lineWidth / 2 + 1) && networkEdgeAvoidsStops(points, a.id, b.id, nodes, radius, clearance)
      })
      base = simplePaths(a, b, grid, radius, lineWidth).filter(safe).sort((first, second) => pathCost(first.points, lineWidth * 5) - pathCost(second.points, lineWidth * 5))[0]
      if (!base) base = channelPaths(a, b, grid).map(points => ({ points, kind: 'channel' as const })).filter(safe).sort((first, second) => pathCost(first.points, lineWidth * 5) - pathCost(second.points, lineWidth * 5))[0]
      if (!base) throw Error('다른 역을 가리지 않는 연결 경로를 이 크기에 배치할 수 없습니다. 더 큰 이미지 크기를 선택해 주세요.')
      basePaths.set(key, base)
    }
    const points = shiftLane(base.points, offsets.get(path.id)!)!
    if (!inside(points, lineWidth / 2 + 1) || !networkEdgeAvoidsStops(points, sourceId, targetId, nodes, radius, lineWidth / 2 + 1)) throw Error('노선과 역 사이의 여백이 부족합니다. 더 큰 이미지 크기를 선택해 주세요.')
    result.push({ routeId: path.id, color: path.color, sourceId, targetId, points: sourceId === ids[0] ? points : points.slice().reverse(), lineWidth, kind: base.kind })
  }
  return result
}
