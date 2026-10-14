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

type BaseCandidate = { points: NetworkPoint[]; kind: NetworkEdge['kind'] }
type BaseGroup = { key: string; sourceId: string; targetId: string; owners: string[]; candidates: BaseCandidate[]; selected: number }
type CorridorSegment = { group: BaseGroup; index: number; a: NetworkPoint; b: NetworkPoint; start: number; end: number }
type Corridor = { ux: number; uy: number; nx: number; ny: number; segments: CorridorSegment[] }
type LaneRun = { a: NetworkPoint; b: NetworkPoint; offset: number; corridor: Corridor; groups: BaseGroup[] }

/** 끝점의 작은 수직 hook은 원에 가려진다. 원 바깥까지 중심을 향하는 직선 접속을 남긴다. */
function centerAccess(points: readonly NetworkPoint[], length: number): boolean {
  return points.length >= 2 && Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) >= length - EPSILON && Math.hypot(points.at(-1)!.x - points.at(-2)!.x, points.at(-1)!.y - points.at(-2)!.y) >= length - EPSILON
}

function corridorSegments(groups: readonly BaseGroup[]): Map<string, Corridor> {
  const corridors = new Map<string, Corridor>()
  for (const group of groups) {
    const points = group.candidates[group.selected].points
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1], b = points[index], dx = b.x - a.x, dy = b.y - a.y
      const horizontal = Math.abs(dy) < EPSILON, vertical = Math.abs(dx) < EPSILON
      const ux = vertical ? 0 : horizontal ? 1 : Math.SQRT1_2
      const uy = horizontal ? 0 : vertical ? 1 : Math.sign(dx * dy) * Math.SQRT1_2
      const nx = -uy, ny = ux, intercept = a.x * nx + a.y * ny
      const key = `${horizontal ? 'h' : vertical ? 'v' : uy > 0 ? 'd+' : 'd-'}:${Math.round(intercept * 1e6)}`
      let corridor = corridors.get(key)
      if (!corridor) { corridor = { ux, uy, nx, ny, segments: [] }; corridors.set(key, corridor) }
      corridor.segments.push({ group, index, a, b, start: a.x * ux + a.y * uy, end: b.x * ux + b.y * uy })
    }
  }
  return corridors
}

/** 같은 직선에서 실제로 함께 쓰는 부분만 나눈다. 같은 노선의 재통과는 새 차선이 아니다. */
function laneRuns(segment: CorridorSegment, corridor: Corridor, routeId: string, routeOrder: Map<string, number>, lineWidth: number): LaneRun[] {
  const low = Math.min(segment.start, segment.end), high = Math.max(segment.start, segment.end)
  const cuts = [segment.start, segment.end, ...corridor.segments.flatMap(item => [item.start, item.end]).filter(value => value > low + EPSILON && value < high - EPSILON)].sort((a, b) => a - b)
  const unique = cuts.filter((value, index) => !index || Math.abs(value - cuts[index - 1]) > EPSILON)
  if (segment.start > segment.end) unique.reverse()
  const pointAt = (amount: number): NetworkPoint => {
    if (Math.abs(amount - segment.start) < EPSILON) return { ...segment.a }
    if (Math.abs(amount - segment.end) < EPSILON) return { ...segment.b }
    const t = (amount - segment.start) / (segment.end - segment.start)
    return { x: segment.a.x + (segment.b.x - segment.a.x) * t, y: segment.a.y + (segment.b.y - segment.a.y) * t }
  }
  const result: LaneRun[] = []
  for (let index = 1; index < unique.length; index++) {
    const mid = (unique[index - 1] + unique[index]) / 2
    const shared = corridor.segments.filter(item => mid > Math.min(item.start, item.end) + EPSILON && mid < Math.max(item.start, item.end) - EPSILON)
    const owners = [...new Set(shared.flatMap(item => item.group.owners))].sort((a, b) => routeOrder.get(a)! - routeOrder.get(b)!)
    const offset = owners.length > 1 ? (owners.indexOf(routeId) - (owners.length - 1) / 2) * lineWidth * 1.35 : 0
    const groups = [...new Set(shared.map(item => item.group))]
    const previous = result.at(-1)
    if (previous && Math.abs(previous.offset - offset) < EPSILON) {
      previous.b = pointAt(unique[index]); previous.groups = [...new Set([...previous.groups, ...groups])]
    } else result.push({ a: pointAt(unique[index - 1]), b: pointAt(unique[index]), offset, corridor, groups })
  }
  return result
}

/** 45도 선에서는 수평/수직으로, 수평·수직 선에서는 45도로 차선에 합류한다. */
function fanRun(run: LaneRun, startAccess: number, endAccess: number, lineWidth: number): NetworkPoint[] | null {
  if (Math.abs(run.offset) < EPSILON) return [run.a, run.b]
  const dx = run.b.x - run.a.x, dy = run.b.y - run.a.y, length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length
  const advance = Math.abs(run.offset)
  if (length < startAccess + endAccess + advance * 2 + lineWidth) return null
  const pointAt = (distance: number, offset = 0): NetworkPoint => ({ x: run.a.x + ux * distance + run.corridor.nx * offset, y: run.a.y + uy * distance + run.corridor.ny * offset })
  return compress([run.a, pointAt(startAccess), pointAt(startAccess + advance, run.offset), pointAt(length - endAccess - advance, run.offset), pointAt(length - endAccess), run.b])
}

/** 중심 경로를 먼저 고른 뒤, 전체 겹침과 서로 다른 역 쌍의 부분 겹침에만 차선을 만든다. */
export function routeNetworkEdges(nodes: readonly NetworkStop[], paths: readonly NetworkPath[], grid: NetworkRoutingGrid, radius: number, lineWidth: number): NetworkEdge[] {
  const byId = new Map(nodes.map(node => [node.id, node]))
  const routeOrder = new Map(paths.map((path, index) => [path.id, index]))
  const clearance = lineWidth / 2 + 2
  const access = radius + Math.max(2, radius * .2) + Math.max(2, radius * .3) / 2 + lineWidth + 2
  const groups = new Map<string, BaseGroup>()
  const inside = (points: readonly NetworkPoint[], padding: number) => points.every(point => point.x >= grid.area.x + padding && point.y >= grid.area.y + padding && point.x <= grid.area.x + grid.area.width - padding && point.y <= grid.area.y + grid.area.height - padding)
  for (const path of paths) for (let index = 1; index < path.nodeIds.length; index++) {
    const ids = [path.nodeIds[index - 1], path.nodeIds[index]].sort(), key = JSON.stringify(ids)
    const existing = groups.get(key)
    if (existing) { if (!existing.owners.includes(path.id)) existing.owners.push(path.id); continue }
    const a = byId.get(ids[0])!, b = byId.get(ids[1])!
    const safe = (candidate: BaseCandidate) => centerAccess(candidate.points, access) && inside(candidate.points, clearance) && networkEdgeAvoidsStops(candidate.points, a.id, b.id, nodes, radius, clearance)
    const simple = simplePaths(a, b, grid, radius, lineWidth).filter(safe).sort((first, second) => pathCost(first.points, lineWidth * 5) - pathCost(second.points, lineWidth * 5))
    const channels = channelPaths(a, b, grid).map(points => ({ points, kind: 'channel' as const })).filter(safe).sort((first, second) => pathCost(first.points, lineWidth * 5) - pathCost(second.points, lineWidth * 5))
    const candidates = [...simple, ...channels]
    if (!candidates.length) throw Error('다른 역을 가리지 않는 연결 경로를 이 크기에 배치할 수 없습니다. 더 큰 이미지 크기를 선택해 주세요.')
    groups.set(key, { key, sourceId: ids[0], targetId: ids[1], owners: [path.id], candidates, selected: 0 })
  }
  // 차선 공간이 부족한 짧은 겹침이나 장애물은 다음 기존 경로 후보로 회피한다.
  const budget = [...groups.values()].reduce((sum, group) => sum + group.candidates.length, 0)
  for (let attempt = 0; attempt < budget; attempt++) {
    const corridors = corridorSegments([...groups.values()])
    const bySegment = new Map<string, { segment: CorridorSegment; corridor: Corridor }>()
    corridors.forEach(corridor => corridor.segments.forEach(segment => bySegment.set(`${segment.group.key}:${segment.index}`, { segment, corridor })))
    const result: NetworkEdge[] = []
    let failed: BaseGroup[] | null = null
    for (const path of paths) {
      for (let index = 1; index < path.nodeIds.length; index++) {
        const sourceId = path.nodeIds[index - 1], targetId = path.nodeIds[index]
        const key = JSON.stringify([sourceId, targetId].sort()), group = groups.get(key)!, base = group.candidates[group.selected]
        const points: NetworkPoint[] = []
        let involved: BaseGroup[] = [group]
        for (let segmentIndex = 1; segmentIndex < base.points.length; segmentIndex++) {
          const { segment, corridor } = bySegment.get(`${key}:${segmentIndex}`)!
          const runs = laneRuns(segment, corridor, path.id, routeOrder, lineWidth)
          for (let runIndex = 0; runIndex < runs.length; runIndex++) {
            const run = runs[runIndex]
            involved = [...new Set([...involved, ...run.groups])]
            const piece = fanRun(run, segmentIndex === 1 && runIndex === 0 ? access : 0, segmentIndex === base.points.length - 1 && runIndex === runs.length - 1 ? access : 0, lineWidth)
            if (!piece) { failed = involved; break }
            points.push(...piece)
          }
          if (failed) break
        }
        const joined = compress(points)
        if (!failed && (!centerAccess(joined, access) || !inside(joined, lineWidth / 2 + 1) || !networkEdgeAvoidsStops(joined, sourceId, targetId, nodes, radius, clearance))) failed = involved
        if (failed) break
        result.push({ routeId: path.id, color: path.color, sourceId, targetId, points: sourceId === group.sourceId ? joined : joined.slice().reverse(), lineWidth, kind: base.kind })
      }
      if (failed) break
    }
    if (!failed) return result
    const alternate = failed.find(group => group.selected + 1 < group.candidates.length)
    if (!alternate) break
    alternate.selected++
  }
  throw Error('노선과 역 사이의 여백이 부족합니다. 더 큰 이미지 크기를 선택해 주세요.')
}
