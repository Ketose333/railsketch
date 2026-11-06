import type { Coordinate, ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import { routeColor } from './scenario'
import type { Rect } from './routeImage'
import {
  diagramLineName, exportedServiceLines, isOwnFamilyRoute, MARK_TAILS, placeTransferMarkRows, routeDiagramName, schematicAreas, schematicMetrics, schematicStations,
  stationLabelLines, stationTransferBadges, terminalBadgeLines, transferMarkRows, transferMarkRowsHeight, transferMarkRowsWidth, transferMarks,
  type DiagramMeasure, type MarkTail, type Point, type SchematicText, type TransferBadge, type TransferMark, type TransferMarkRow,
} from './diagramGrammar'
import { singleStationExtent } from './schematicSpacing'

export type NetworkNode = { id: string; name: string; coordinate: Coordinate; stations: ScenarioStation[]; routeIds: string[] }
export type NetworkPath = { id: string; name: string; color: string; nodeIds: string[] }
export type NetworkTopology = { nodes: NetworkNode[]; paths: NetworkPath[]; excludedStations: number; excludedRoutes: number }
export type LabelAlign = 'left' | 'center' | 'right'
/** 그린 역. cell 은 0/45/90° 격자 위치, label 은 역 바로 옆에 둔 역명 상자다. */
export type NetworkStop = NetworkNode & { x: number; y: number; cell: Point; linked: boolean; color: string; symbolRadius: number; label: Rect; labelLines: string[]; labelAlign: LabelAlign; marks: TransferMark[]; markLabels: SchematicText[] }
/** 노선 하나의 그림 경로(종점 배지까지). 함께 지나는 구간은 다른 노선과 평행하게 옮겨져 있다. */
export type NetworkLine = { routeId: string; color: string; points: Point[] }
export type NetworkTerminal = Point & { routeId: string; color: string; radius: number; size: number; lines: string[]; lineHeight: number }
export type NetworkSchematicLayout = Omit<NetworkTopology, 'nodes'> & {
  nodes: NetworkStop[]; lines: NetworkLine[]; terminals: NetworkTerminal[]
  fontSize: number; step: number; radius: number; transferRadius: number; lineWidth: number; markWidth: number; corner: number; legend: Rect
}

/** 환승 설정이 같은 역만 공유 노드로 묶는다. 같은 이름·좌표 및 기존역 연결은 가상 환승의 근거가 아니다. */
export function networkTopology(routes: readonly ScenarioRoute[]): NetworkTopology {
  const nodes = new Map<string, NetworkNode>()
  const paths: NetworkPath[] = []
  let excludedStations = 0, excludedRoutes = 0
  for (const route of routes) {
    const stops = schematicStations(route)
    excludedStations += route.stations.length - stops.length
    const idOf = (station: ScenarioStation) => station.interchangeId ? `interchange:${station.interchangeId}` : `station:${JSON.stringify([route.id, station.id])}`
    // 연속한 같은 환승 묶음은 한 역이다. 서로 다른 역이 2개 미만이면 선을 그릴 수 없어 제외한다.
    if (stops.length < 2 || stops.filter((station, k) => k === 0 || idOf(station) !== idOf(stops[k - 1])).length < 2) { excludedRoutes++; continue }
    const nodeIds = stops.map(station => {
      const id = idOf(station)
      const existing = nodes.get(id)
      if (existing) {
        existing.stations.push(station)
        if (!existing.routeIds.includes(route.id)) existing.routeIds.push(route.id)
        const names = [...new Set(existing.stations.map(item => item.name.trim() || '이름 없는 역'))]
        existing.name = names.join(' / ')
      } else nodes.set(id, { id, name: station.name.trim() || '이름 없는 역', coordinate: [...station.coordinate], stations: [station], routeIds: [route.id] })
      return id
    })
    paths.push({ id: route.id, name: route.name.trim() || '이름 없는 노선', color: routeColor(route), nodeIds })
  }
  if (!paths.length) throw Error('전체 노선도에는 선 위 정차역이 2개 이상인 노선이 필요합니다.')
  return { nodes: [...nodes.values()], paths, excludedStations, excludedRoutes }
}

const DIRECTIONS: Point[] = [{ x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: -1 }, { x: 1, y: -1 }]
const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k })
const length = (a: Point) => Math.hypot(a.x, a.y)
const unit = (a: Point): Point => { const l = length(a) || 1; return { x: a.x / l, y: a.y / l } }
const octilinear = (d: Point) => d.x === 0 || d.y === 0 || Math.abs(d.x) === Math.abs(d.y)
const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`
function segmentDistance(p: Point, a: Point, b: Point): number {
  const d = sub(b, a), l2 = d.x * d.x + d.y * d.y
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / l2)) : 0
  return length(sub(p, add(a, scale(d, t))))
}

type Grid = { cells: Point[]; routes: Map<string, Point[]> }
/**
 * 지리 위치에서 출발해 연결 구간을 0/45/90° 단위 벡터로 당기고(간격 균일화), 노선의 중간 역은 앞뒤 역의 가운데로 펴며,
 * 이웃이 아닌 역과 구간은 밀어낸 뒤 정수 격자에 맞춘다. 지리 위치로 약하게 되돌려 전체 방향을 유지한다. 같은 입력이면 같은 결과다.
 */
function embedGrid(topology: NetworkTopology): Grid {
  const { nodes, paths } = topology, n = nodes.length
  const index = new Map(nodes.map((node, i) => [node.id, i]))
  const meanLat = nodes.reduce((sum, node) => sum + node.coordinate[1], 0) / n * Math.PI / 180
  const geo = nodes.map(node => ({ x: node.coordinate[0] * Math.cos(meanLat), y: -node.coordinate[1] }))
  const keys = new Set<string>(), edges: [number, number][] = [], triples: [number, number, number][] = []
  const adjacent = Array.from({ length: n }, () => new Set<number>())
  for (const path of paths) {
    const ids = path.nodeIds.map(id => index.get(id)!)
    ids.forEach((a, k) => {
      const b = ids[k + 1]
      if (b !== undefined && a !== b && !keys.has(edgeKey(a, b))) { keys.add(edgeKey(a, b)); edges.push([a, b]); adjacent[a].add(b); adjacent[b].add(a) }
      if (k > 0 && b !== undefined && ids[k - 1] !== b) triples.push([ids[k - 1], a, b])
    })
  }
  const lengths = edges.map(([a, b]) => length(sub(geo[a], geo[b]))).filter(value => value > 1e-12).sort((a, b) => a - b)
  const unitLength = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 1
  const center = { x: geo.reduce((sum, p) => sum + p.x, 0) / n, y: geo.reduce((sum, p) => sum + p.y, 0) / n }
  // 같은 좌표의 서로 다른 역은 결정적으로 조금 벌린다.
  const anchor = geo.map((p, i) => add(scale(sub(p, center), 1 / unitLength), { x: Math.cos(i * 2.399) * 1e-3, y: Math.sin(i * 2.399) * 1e-3 }))
  const p = anchor.map(point => ({ ...point }))
  const rounds = 320
  for (let round = 0; round < rounds; round++) {
    const progress = round / rounds, pull = .25 + .5 * progress
    for (const [a, b] of edges) {
      const d = sub(p[b], p[a]), k = ((Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) % 8) + 8) % 8
      const c = scale(sub(DIRECTIONS[k], d), pull / 2)
      p[a] = sub(p[a], c); p[b] = add(p[b], c)
    }
    for (const [a, b, c] of triples) p[b] = add(p[b], scale(sub(scale(add(p[a], p[c]), .5), p[b]), .12))
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (adjacent[i].has(j)) continue
      const d = sub(p[j], p[i]), dist = length(d)
      if (dist >= .95) continue
      const push = scale(dist > 1e-9 ? scale(d, 1 / dist) : { x: Math.cos(i + j), y: Math.sin(i + j) }, (.95 - dist) / 4)
      p[i] = sub(p[i], push); p[j] = add(p[j], push)
    }
    for (let k = 0; k < n; k++) for (const [a, b] of edges) {
      if (k === a || k === b) continue
      const dist = segmentDistance(p[k], p[a], p[b])
      if (dist >= .45) continue
      const d = sub(p[b], p[a]), l2 = d.x * d.x + d.y * d.y || 1, t = Math.max(0, Math.min(1, ((p[k].x - p[a].x) * d.x + (p[k].y - p[a].y) * d.y) / l2))
      const away = sub(p[k], add(p[a], scale(d, t))), direction = length(away) > 1e-9 ? unit(away) : unit({ x: -d.y, y: d.x })
      p[k] = add(p[k], scale(direction, (.45 - dist) / 2))
    }
    const back = .06 * (1 - progress) + .004
    for (let i = 0; i < n; i++) p[i] = add(p[i], scale(sub(anchor[i], p[i]), back))
  }
  // 연결이 많은 역부터 가장 가까운 빈 격자점에 둔다.
  const cells: Point[] = Array(n), taken = new Set<string>()
  const order = nodes.map((_node, i) => i).sort((a, b) => adjacent[b].size - adjacent[a].size || a - b)
  for (const i of order) {
    const base = { x: Math.round(p[i].x), y: Math.round(p[i].y) }
    let best: Point | null = null, bestCost = Infinity
    for (let r = 0; !best; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
      const cell = { x: base.x + dx, y: base.y + dy }
      if (taken.has(`${cell.x},${cell.y}`)) continue
      const cost = length(sub(cell, p[i]))
      if (cost < bestCost) { bestCost = cost; best = cell }
    }
    cells[i] = best!; taken.add(`${best!.x},${best!.y}`)
  }
  // 0/45/90°가 아닌 구간만 한 번 꺾는다. 두 꺾는 방법 중 다른 역에서 더 먼 쪽을 고른다.
  const routeEdge = (a: number, b: number): Point[] => {
    const d = sub(cells[b], cells[a])
    if (octilinear(d)) return [cells[a], cells[b]]
    const m = Math.min(Math.abs(d.x), Math.abs(d.y)), diagonal = { x: Math.sign(d.x) * m, y: Math.sign(d.y) * m }
    const options = [[cells[a], add(cells[a], diagonal), cells[b]], [cells[a], sub(cells[b], diagonal), cells[b]]]
    const clearance = (points: Point[]) => Math.min(Infinity, ...cells.flatMap((cell, k) => k === a || k === b ? [] : [segmentDistance(cell, points[0], points[1]), segmentDistance(cell, points[1], points[2])]))
    return clearance(options[0]) >= clearance(options[1]) ? options[0] : options[1]
  }
  const routes = new Map<string, Point[]>(edges.map(([a, b]) => [`${a}:${b}`, routeEdge(a, b)]))
  // 격자에 맞춘 뒤 선이 자기 역이 아닌 역을 지나거나 다른 구간과 같은 자리에 겹치면, 관련 역을 위반이 줄어드는 가까운 빈 칸으로 옮긴다.
  const violations = (): { edge: [number, number]; node: number }[] => {
    const found: { edge: [number, number]; node: number }[] = []
    const pieces = edges.flatMap(edge => { const points = routes.get(`${edge[0]}:${edge[1]}`)!; return points.slice(0, -1).map((p, k) => ({ edge, a: p, b: points[k + 1] })) })
    for (const piece of pieces) for (let k = 0; k < n; k++) if (k !== piece.edge[0] && k !== piece.edge[1] && segmentDistance(cells[k], piece.a, piece.b) < .3) found.push({ edge: piece.edge, node: k })
    pieces.forEach((s, index) => pieces.slice(index + 1).forEach(t => {
      const d1 = sub(s.b, s.a), d2 = sub(t.b, t.a)
      const offset = sub(t.a, s.a)
      if (Math.abs(d1.x * d2.y - d1.y * d2.x) > 1e-9 || Math.abs(d1.x * offset.y - d1.y * offset.x) > 1e-9) return
      const u = unit(d1), along = (p: Point) => (p.x - s.a.x) * u.x + (p.y - s.a.y) * u.y
      if (Math.min(Math.max(along(t.a), along(t.b)), length(d1)) - Math.max(Math.min(along(t.a), along(t.b)), 0) > 1e-6) found.push({ edge: s.edge, node: t.edge[0] })
    }))
    return found
  }
  const reroute = (k: number) => { for (const other of adjacent[k]) { const [a, b] = routes.has(`${k}:${other}`) ? [k, other] : [other, k]; routes.set(`${a}:${b}`, routeEdge(a, b)) } }
  let remaining = violations()
  // 보정은 결정적인 상한(단계 90회·반경 2칸) 안에서만 한다. 큰 망에서 화면이 오래 멈추지 않게 한다.
  for (let step = 0; step < Math.min(n * 3, 90) && remaining.length; step++) {
    const { edge, node } = remaining[0]
    let best: { count: number; mover: number; cell: Point } | null = null
    for (const mover of [node, edge[0], edge[1]]) {
      const original = cells[mover]
      for (let r = 1; r <= 2; r++) for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
        const cell = { x: original.x + dx, y: original.y + dy }
        if (taken.has(`${cell.x},${cell.y}`)) continue
        cells[mover] = cell
        reroute(mover)
        const count = violations().length + r * .01
        if (!best || count < best.count) best = { count, mover, cell }
      }
      cells[mover] = original
      reroute(mover)
    }
    if (!best || best.count >= remaining.length) break
    taken.delete(`${cells[best.mover].x},${cells[best.mover].y}`); cells[best.mover] = best.cell; taken.add(`${best.cell.x},${best.cell.y}`)
    reroute(best.mover)
    remaining = violations()
  }
  return { cells, routes }
}

/** 각 노선의 격자 경로(역 사이 꺾임 포함)와, 두 역 사이를 함께 지나는 노선의 평행선 번호. */
function routedPaths(topology: NetworkTopology, grid: Grid) {
  const index = new Map(topology.nodes.map((node, i) => [node.id, i]))
  const users = new Map<string, number[]>()
  topology.paths.forEach((path, pathIndex) => path.nodeIds.forEach((id, k) => {
    const next = path.nodeIds[k + 1]
    if (next === undefined || next === id) return
    const key = edgeKey(index.get(id)!, index.get(next)!), list = users.get(key) ?? []
    if (!list.includes(pathIndex)) list.push(pathIndex)
    users.set(key, list)
  }))
  return topology.paths.map((path, pathIndex) => {
    const ids = path.nodeIds.map(id => index.get(id)!).filter((id, k, all) => k === 0 || all[k - 1] !== id)
    const legs = ids.slice(0, -1).map((a, k) => {
      const b = ids[k + 1], list = users.get(edgeKey(a, b))!
      const points = grid.routes.get(`${a}:${b}`) ?? [...grid.routes.get(`${b}:${a}`)!].reverse()
      // 작은 번호 → 큰 번호 방향을 기준으로 차선을 정해, 반대 방향으로 지나는 노선도 같은 차선 순서를 쓴다.
      const lane = list.length > 1 ? (list.indexOf(pathIndex) - (list.length - 1) / 2) * (a < b ? 1 : -1) : 0
      return { from: a, to: b, points, lane }
    })
    return { path, ids, legs }
  })
}

/** 구간마다 평행 이동량이 다른 꺾은선을 잇는다. 꺾이는 곳은 두 이동선의 교점, 곧게 이어지며 차선만 바뀌면 두 점을 둔다. */
function offsetPolyline(segments: { a: Point; b: Point; offset: number }[]): Point[] {
  const shifted = segments.map(s => { const d = unit(sub(s.b, s.a)), normal = { x: -d.y, y: d.x }; return { a: add(s.a, scale(normal, s.offset)), b: add(s.b, scale(normal, s.offset)) } })
  const points: Point[] = [shifted[0].a]
  for (let i = 0; i < shifted.length - 1; i++) {
    const s = shifted[i], t = shifted[i + 1], d1 = sub(s.b, s.a), d2 = sub(t.b, t.a), cross = d1.x * d2.y - d1.y * d2.x
    if (Math.abs(cross) < 1e-9 * (length(d1) * length(d2) || 1)) {
      points.push(s.b)
      if (length(sub(s.b, t.a)) > 1e-6) points.push(t.a)
      continue
    }
    const k = ((t.a.x - s.a.x) * d2.y - (t.a.y - s.a.y) * d2.x) / cross
    points.push(add(s.a, scale(d1, k)))
  }
  points.push(shifted.at(-1)!.b)
  return points.filter((point, i) => i === 0 || length(sub(point, points[i - 1])) > 1e-6)
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const pad = (box: Rect, value: number): Rect => ({ x: box.x - value, y: box.y - value, width: box.width + value * 2, height: box.height + value * 2 })
const circle = (p: Point, r: number): Rect => ({ x: p.x - r, y: p.y - r, width: r * 2, height: r * 2 })
function union(boxes: Rect[]): Rect {
  const left = Math.min(...boxes.map(box => box.x)), top = Math.min(...boxes.map(box => box.y))
  return { x: left, y: top, width: Math.max(...boxes.map(box => box.x + box.width)) - left, height: Math.max(...boxes.map(box => box.y + box.height)) - top }
}
/** 굵기 width 인 선분이 상자에 닿는지. */
function segmentHitsBox(a: Point, b: Point, width: number, box: Rect): boolean {
  const grown = pad(box, width / 2)
  if (Math.max(a.x, b.x) < grown.x || Math.min(a.x, b.x) > grown.x + grown.width || Math.max(a.y, b.y) < grown.y || Math.min(a.y, b.y) > grown.y + grown.height) return false
  const inside = (p: Point) => p.x >= grown.x && p.x <= grown.x + grown.width && p.y >= grown.y && p.y <= grown.y + grown.height
  if (inside(a) || inside(b)) return true
  const corners = [{ x: grown.x, y: grown.y }, { x: grown.x + grown.width, y: grown.y }, { x: grown.x + grown.width, y: grown.y + grown.height }, { x: grown.x, y: grown.y + grown.height }]
  const signs = corners.map(p => Math.sign((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)))
  return signs.some(value => value >= 0) && signs.some(value => value <= 0)
}
const segmentsCross = (a: Point, b: Point, c: Point, d: Point) => {
  const o = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}

type Prepared = { node: NetworkNode; linked: boolean; color: string; lines: string[]; width: number; badges: TransferBadge[] }
/** 역명 자리 후보. 단일 노선도처럼 오른쪽을 가장 먼저 본다. */
const LABEL_PLACES: { dir: Point; cost: number; align: LabelAlign }[] = [
  { dir: { x: 1, y: 0 }, cost: 0, align: 'left' }, { dir: { x: -1, y: 0 }, cost: .4, align: 'right' }, { dir: { x: 0, y: 1 }, cost: .8, align: 'center' }, { dir: { x: 0, y: -1 }, cost: .8, align: 'center' },
  { dir: { x: 1, y: 1 }, cost: 1.2, align: 'left' }, { dir: { x: 1, y: -1 }, cost: 1.2, align: 'left' }, { dir: { x: -1, y: 1 }, cost: 1.4, align: 'right' }, { dir: { x: -1, y: -1 }, cost: 1.4, align: 'right' },
]
const TAILS: MarkTail[] = ['sw', 'se', 'nw', 'ne']
const CONFLICT = 1000

/** 글자 크기 F·역 간격 L로 전체망을 배치한다. 겹침이 남으면 conflicts 로 알린다. */
function build(topology: NetworkTopology, grid: Grid, prepared: Prepared[], F: number, L: number, measure: DiagramMeasure) {
  // 여러 노선이 모이는 전체망은 단일 노선도보다 촘촘하다. 환승 막대는 역 중심에서 노선명 쪽으로만 뻗고(반대편 선과 겹치지 않게), 노선명은 한 단계 작게 쓴다.
  const base = schematicMetrics(F)
  // 전체망은 역 중심에서 꼬리로만 막대를 뻗으므로 여러 막대의 머리가 역 기호 안에 남도록 단일 노선도(0.285F)보다 한 단계 가늘고 촘촘하게 둔다(#97).
  const m = { ...base, markLow: F * 1.45, markHigh: 0, markWidth: Math.max(2.5, F * .22), markSpacing: Math.max(2.5, F * .22), numberSize: Math.max(9, F * .82), nameSize: Math.max(9, F * .6) }
  const lineWidth = m.lineWidth, laneGap = lineWidth + Math.max(1, F * .1), gap = F * .35, textPad = Math.max(1, F * .12)
  const routed = routedPaths(topology, grid)
  const px = (cell: Point): Point => ({ x: cell.x * L, y: cell.y * L })
  const centers = grid.cells.map(px)
  const laneSpread = topology.nodes.map(() => 0)
  const lines: NetworkLine[] = routed.map(({ path, legs }) => {
    for (const leg of legs) { const spread = Math.abs(leg.lane) * laneGap; laneSpread[leg.from] = Math.max(laneSpread[leg.from], spread); laneSpread[leg.to] = Math.max(laneSpread[leg.to], spread) }
    const segments = legs.flatMap(leg => leg.points.slice(0, -1).map((point, k) => ({ a: px(point), b: px(leg.points[k + 1]), offset: leg.lane * laneGap })))
    return { routeId: path.id, color: path.color, points: offsetPolyline(segments) }
  })
  // 환승역 원은 지나가는 모든 평행선을 덮는다.
  const symbol = prepared.map((item, i) => item.linked ? Math.max(m.transferRadius, laneSpread[i] + lineWidth / 2 + 1) : m.radius)
  const extent = prepared.map((item, i) => singleStationExtent(symbol[i], item.linked))
  const stationBoxes = centers.map((c, i) => circle(c, extent[i]))
  const segmentsOf = (line: NetworkLine) => line.points.slice(0, -1).map((a, k) => ({ a, b: line.points[k + 1], routeId: line.routeId }))
  const routeSegments = lines.flatMap(segmentsOf)
  // 시·종점 배지는 마지막 구간의 바깥 방향부터 다른 선·역·배지와 닿지 않는 첫 방향에 두고 노선색으로 잇는다.
  const terminals: NetworkTerminal[] = [], used = new Map<number, number>()
  let terminalConflicts = 0
  routed.forEach(({ path, ids }, pathIndex) => {
    const text = terminalBadgeLines(path.name), numbered = text.length === 1 && /^\d+$/.test(text[0])
    const size = numbered ? m.terminalRadius * (text[0].length > 1 ? 1.05 : 1.4) : Math.max(6, Math.min(m.terminalRadius * .68, m.terminalRadius * 1.45 / (text.length * 1.05)))
    const points = lines[pathIndex].points
    const ends = [{ node: ids[0], at: points[0], before: points[1], start: true }, { node: ids.at(-1)!, at: points.at(-1)!, before: points.at(-2)!, start: false }]
    for (const end of ends) {
      const outward = unit(sub(end.at, end.before)), angle = Math.atan2(outward.y, outward.x), count = used.get(end.node) ?? 0
      const distance = extent[end.node] + m.terminalRadius + F * .45
      const candidates = [0, 1, -1, 2, -2, 3, -3, 4].map(k => angle + (k + count * 2) * Math.PI / 4).map(a => add(end.at, { x: Math.cos(a) * distance, y: Math.sin(a) * distance }))
      const free = (p: Point) => !routeSegments.some(s => segmentDistance(p, s.a, s.b) < m.terminalRadius + lineWidth / 2 + 1 || segmentsCross(end.at, p, s.a, s.b))
        && !stationBoxes.some((box, k) => k !== end.node && overlaps(box, circle(p, m.terminalRadius + 1)))
        && !terminals.some(other => length(sub(other, p)) < m.terminalRadius * 2 + 2)
      const position = candidates.find(free) ?? candidates[0]
      if (!free(position)) terminalConflicts++
      used.set(end.node, count + 1)
      terminals.push({ ...position, routeId: path.id, color: path.color, radius: m.terminalRadius, size, lines: text, lineHeight: size * 1.05 })
      if (end.start) points.unshift(position); else points.push(position)
    }
  })
  const segments = lines.flatMap(segmentsOf)
  const incident = (i: number, s: { a: Point; b: Point }) => segmentDistance(centers[i], s.a, s.b) < symbol[i] + 1e-6
  // 역 기호와 종점 배지는 원으로 판정한다(외접 사각형은 45° 막대를 과하게 막는다).
  const fixed: { c: Point; r: number }[] = [...centers.map((c, k) => ({ c, r: extent[k] })), ...terminals.map(t => ({ c: t, r: t.radius + 1 }))]
  const boxHitsCircle = (box: Rect, o: { c: Point; r: number }) => length(sub(o.c, { x: Math.max(box.x, Math.min(o.c.x, box.x + box.width)), y: Math.max(box.y, Math.min(o.c.y, box.y + box.height)) })) < o.r
  const placedBoxes: Rect[] = [], placedBars: { a: Point; b: Point }[] = []
  // 선이 자기 역이 아닌 역을 지나거나, 다른 노선과 같은 자리에 겹치면 그 배치는 쓰지 않는다(교차는 허용).
  let conflicts = terminalConflicts
  for (const s of segments) for (let k = 0; k < centers.length; k++) {
    const touches = (p: Point) => length(sub(p, centers[k])) <= symbol[k] + lineWidth
    if (!touches(s.a) && !touches(s.b) && segmentDistance(centers[k], s.a, s.b) < extent[k] + lineWidth / 2) conflicts++
  }
  segments.forEach((s, index) => segments.slice(index + 1).forEach(t => {
    if (s.routeId === t.routeId) return
    const d1 = unit(sub(s.b, s.a)), d2 = unit(sub(t.b, t.a))
    if (Math.abs(d1.x * d2.y - d1.y * d2.x) > 1e-6) return
    const offset = Math.abs((t.a.x - s.a.x) * d1.y - (t.a.y - s.a.y) * d1.x)
    const along = (p: Point) => (p.x - s.a.x) * d1.x + (p.y - s.a.y) * d1.y, sLength = length(sub(s.b, s.a))
    const lo = Math.min(along(t.a), along(t.b)), hi = Math.max(along(t.a), along(t.b))
    if (offset < lineWidth && Math.min(hi, sLength) - Math.max(lo, 0) > lineWidth) conflicts++
  }))
  // 환승 표식이 많은 역, 환승역, 긴 역명 순으로 자리를 먼저 정한다.
  const order = prepared.map((_item, i) => i).sort((a, b) => prepared[b].badges.length - prepared[a].badges.length || Number(prepared[b].linked) - Number(prepared[a].linked) || prepared[b].width - prepared[a].width || a - b)
  const result: { label: Rect; align: LabelAlign; marks: TransferMark[]; markLabels: SchematicText[] }[] = Array(prepared.length)
  for (const i of order) {
    const item = prepared[i], c = centers[i]
    const height = item.lines.length > 1 ? Math.ceil(F * 2.3) : m.labelHeight
    const rows: TransferMarkRow[] = transferMarkRows(item.badges, m, measure)
    const blockWidth = transferMarkRowsWidth(rows, F), blockHeight = transferMarkRowsHeight(rows)
    // 역에서 나가는 방향. 역을 그냥 지나는 선분은 양쪽 방향 모두다.
    const directions = segments.filter(s => incident(i, s)).flatMap(s => {
      const nearA = length(sub(s.a, c)) <= symbol[i] + 1e-6, nearB = length(sub(s.b, c)) <= symbol[i] + 1e-6
      return [...(nearB ? [] : [unit(sub(s.b, s.a))]), ...(nearA ? [] : [unit(sub(s.a, s.b))])]
    })
    let best: { cost: number; label: Rect; align: LabelAlign; marks: TransferMark[]; markLabels: SchematicText[]; boxes: Rect[]; bars: { a: Point; b: Point }[] } | null = null
    for (const tail of item.badges.length ? TAILS : [null]) {
      let tailCost = 0, marks: TransferMark[] = [], markLabels: SchematicText[] = [], block: Rect | null = null
      if (tail) {
        const t = MARK_TAILS[tail]
        // 이 역에서 같은 방향으로 나가는 선이 있으면 그 꼬리 방향은 피한다.
        tailCost = (tail === 'sw' ? 0 : .3) + directions.filter(d => d.x * t.x + d.y * t.y > .95).length * CONFLICT
        marks = transferMarks(item.badges, m, tail).map(mark => ({ ...mark, from: add(c, mark.from), to: add(c, mark.to) }))
        const west = t.x < 0, south = t.y > 0
        const edgeX = west ? Math.min(...marks.map(mark => mark.from.x)) - m.markWidth / 2 - F * .18 : Math.max(...marks.map(mark => mark.from.x)) + m.markWidth / 2 + F * .18
        // 묶음은 꼬리 방향 사분면 안에 쌓아 역을 가로·세로로 지나는 선과 겹치지 않게 한다.
        const top = south ? Math.min(...marks.map(mark => mark.from.y)) : Math.max(...marks.map(mark => mark.from.y)) - blockHeight
        markLabels = placeTransferMarkRows(rows, edgeX, top, F, west ? 'right' : 'left')
        block = { x: west ? edgeX - blockWidth : edgeX, y: top, width: blockWidth, height: blockHeight }
      }
      const bars = marks.map(mark => ({ a: mark.from, b: mark.to }))
      const barHits = { barLine: 0, barSymbol: 0, barText: 0 }
      for (const bar of bars) {
        barHits.barLine += segments.filter(s => !incident(i, s) && (segmentsCross(bar.a, bar.b, s.a, s.b) || segmentDistance(bar.a, s.a, s.b) < (m.markWidth + lineWidth) / 2 || segmentDistance(bar.b, s.a, s.b) < (m.markWidth + lineWidth) / 2)).length
        barHits.barSymbol += fixed.filter((other, k) => k !== i && segmentDistance(other.c, bar.a, bar.b) < other.r + m.markWidth / 2).length
        barHits.barText += placedBoxes.filter(other => segmentHitsBox(bar.a, bar.b, m.markWidth, other)).length
      }
      // 옆(동·서)의 역명은 위아래로, 위아래(남·북)의 역명은 좌우로 반 칸까지 비키거나 조금 더 바깥에 두어 대각선으로 나가는 선을 피한다. 역에는 계속 붙어 있다.
      for (const place of LABEL_PLACES) for (const nudge of [0, .5, -.5]) for (const push of [0, F * .6]) {
        // 역명은 역 기호와, 그 방향으로 뻗은 환승 막대 끝보다 바깥에 둔다.
        const d = place.dir, k = d.x !== 0 && d.y !== 0 ? Math.SQRT1_2 : 1
        if (nudge && d.x !== 0 && d.y !== 0) continue
        const reach = (axis: 'x' | 'y', sign: number) => Math.max(extent[i] * k, ...bars.flatMap(bar => [bar.a, bar.b]).filter(p => Math.sign(p[axis] - c[axis]) === sign).map(p => Math.abs(p[axis] - c[axis]) + m.markWidth / 2))
        const ax = c.x + (d.x ? d.x * (reach('x', d.x) + gap + push) : nudge * item.width), ay = c.y + (d.y ? d.y * (reach('y', d.y) + gap + push) : nudge * height)
        const label = { x: d.x > 0 ? ax : d.x < 0 ? ax - item.width : ax - item.width / 2, y: d.y > 0 ? ay : d.y < 0 ? ay - height : ay - height / 2, width: item.width, height }
        // 겹침 종류별 개수(막대·글자가 선·기호·다른 글자에 닿는 수). 하나라도 있으면 이 자리는 쓰지 않는다.
        const why = { ...barHits, textLine: 0, textSymbol: 0, textText: 0, textBar: 0, ownBar: 0, ownBlock: 0 }
        for (const box of block ? [label, block] : [label]) {
          const padded = pad(box, textPad)
          why.textLine += segments.filter(s => segmentHitsBox(s.a, s.b, lineWidth, padded)).length
          why.textSymbol += fixed.filter(other => boxHitsCircle(padded, other)).length
          why.textText += placedBoxes.filter(other => overlaps(padded, other)).length
          why.textBar += placedBars.filter(bar => segmentHitsBox(bar.a, bar.b, m.markWidth, padded)).length
          if (box === label) why.ownBar += bars.filter(bar => segmentHitsBox(bar.a, bar.b, m.markWidth, padded)).length
        }
        if (block && overlaps(pad(label, textPad), block)) why.ownBlock++
        const hits = Object.values(why).reduce((sum, value) => sum + value, 0)
        const cost = hits * CONFLICT + place.cost + (nudge ? .25 : 0) + (push ? .5 : 0) + tailCost
        if (!best || cost < best.cost) best = { cost, label, align: place.align, marks, markLabels, boxes: block ? [label, block] : [label], bars }
      }
    }
    if (best!.cost >= CONFLICT) conflicts++
    placedBoxes.push(...best!.boxes); placedBars.push(...best!.bars)
    result[i] = { label: best!.label, align: best!.align, marks: best!.marks, markLabels: best!.markLabels }
  }
  const nodes: NetworkStop[] = prepared.map((item, i) => ({ ...item.node, x: centers[i].x, y: centers[i].y, cell: grid.cells[i], linked: item.linked, color: item.color, symbolRadius: symbol[i], label: result[i].label, labelLines: item.lines, labelAlign: result[i].align, marks: result[i].marks, markLabels: result[i].markLabels }))
  const bounds = networkSchematicArtworkBounds({ nodes, lines, terminals, lineWidth, markWidth: m.markWidth })
  return { nodes, lines, terminals, bounds, conflicts, metrics: m }
}

/** 그린 요소 전체(선·종점 배지·역 기호·역명·환승 막대와 노선명)의 범위. 기호 범례는 따로 둔다. */
export function networkSchematicArtworkBounds(diagram: Pick<NetworkSchematicLayout, 'nodes' | 'lines' | 'terminals' | 'lineWidth' | 'markWidth'>): Rect {
  const { lineWidth, markWidth } = diagram
  return union([
    ...diagram.lines.flatMap(line => line.points.map(point => circle(point, (lineWidth + 1.5) / 2))),
    ...diagram.nodes.flatMap(node => [circle(node, singleStationExtent(node.symbolRadius, node.linked)), node.label, ...node.marks.flatMap(mark => [circle(mark.from, markWidth / 2), circle(mark.to, markWidth / 2)]), ...node.markLabels.map(text => text.box)]),
    ...diagram.terminals.map(t => circle(t, t.radius + 1)),
  ])
}

/**
 * 전체망 노선도(#80). 단일 노선도와 같은 문법(역 기호·역명·45° 환승 막대와 약칭·종점 배지)을 쓴다.
 * 역은 0/45/90° 격자에, 역명은 역 바로 옆의 겹치지 않는 자리에 두고, 두 명시 환승역 사이를 함께 지나는 노선은 평행선으로 묶는다.
 * 크기가 부족하면 역 간격, 다음으로 글자 크기를 줄이며 최소 크기에서도 겹치면 이유를 알린다. 그림 좌표는 저장 자료를 바꾸지 않는다.
 */
export function networkSchematicLayout(routes: readonly ScenarioRoute[], baseline: Pick<Baseline, 'stations' | 'lines'>, area: Rect, fontSize: number, measure: DiagramMeasure): NetworkSchematicLayout {
  const { content, legend } = schematicAreas(area, fontSize)
  const topology = networkTopology(routes)
  const usable = routes.filter(route => topology.paths.some(path => path.id === route.id))
  // 같은 번호 노선의 지역 구분(예: 수도권 1호선)은 이 그림 전체의 연결역 범위로 한 번 정한다.
  const exportedServices = exportedServiceLines(usable.flatMap(route => schematicStations(route)), baseline)
  const context = new Map(usable.map(route => {
    const ownName = routeDiagramName(route)
    return [route.id, { routeId: route.id, ownName, ownFamily: isOwnFamilyRoute(schematicStations(route), ownName, baseline, exportedServices), baseline, exportedServices, routes: [] }]
  }))
  // 가상 노선끼리의 환승은 한 역으로 합쳐 그리므로 막대는 기존 노선만 표시한다.
  const routeOf = new Map(usable.flatMap(route => schematicStations(route).map(station => [station, route.id] as const)))
  const colors = new Map(topology.paths.map(path => [path.id, path.color]))
  const grid = embedGrid(topology)
  const prepare = (F: number): Prepared[] => topology.nodes.map(node => {
    const linked = node.routeIds.length > 1 || node.stations.some(station => station.connectsToStationId)
    const badges = new Map<string, TransferBadge>()
    for (const station of node.stations) for (const badge of stationTransferBadges(station, context.get(routeOf.get(station)!)!)) {
      const name = diagramLineName(badge)
      if (!badges.has(name)) badges.set(name, badge)
    }
    const lines = stationLabelLines(node.name)
    return { node, linked, color: colors.get(node.routeIds[0])!, lines, width: Math.max(...lines.map(line => Math.ceil(measure(line, F, linked ? 700 : 500)))), badges: [...badges.values()] }
  })
  const span = (axis: 'x' | 'y') => Math.max(...grid.cells.map(cell => cell[axis])) - Math.min(...grid.cells.map(cell => cell[axis]))
  const columns = span('x'), rows = span('y')
  const smallest = Math.min(fontSize, Math.max(9, Math.round(fontSize * .55)))
  let widest = 0
  for (let F = fontSize; F >= smallest; F = F > smallest ? Math.max(smallest, Math.floor(F * .9)) : smallest - 1) {
    const prepared = prepare(F)
    widest = Math.max(...prepared.map(item => item.width))
    if (widest > content.width) continue
    let L = Math.min(content.width / Math.max(1, columns + 1), content.height / Math.max(1, rows + 1), F * 5)
    for (let attempt = 0; attempt < 8 && L >= F * 1.6; attempt++) {
      const drawn = build(topology, grid, prepared, F, L, measure)
      const fit = Math.min(content.width / drawn.bounds.width, content.height / drawn.bounds.height)
      if (fit >= 1 - 1e-9 && !drawn.conflicts) {
        const delta = { x: content.x + (content.width - drawn.bounds.width) / 2 - drawn.bounds.x, y: content.y + (content.height - drawn.bounds.height) / 2 - drawn.bounds.y }
        const move = <T extends Point>(point: T): T => ({ ...point, x: point.x + delta.x, y: point.y + delta.y })
        const box = (rect: Rect): Rect => ({ ...rect, x: rect.x + delta.x, y: rect.y + delta.y })
        const m = drawn.metrics
        return {
          paths: topology.paths, excludedStations: topology.excludedStations, excludedRoutes: topology.excludedRoutes,
          nodes: drawn.nodes.map(node => ({ ...move(node), label: box(node.label), marks: node.marks.map(mark => ({ ...mark, from: move(mark.from), to: move(mark.to) })), markLabels: node.markLabels.map(text => ({ ...text, box: box(text.box) })) })),
          lines: drawn.lines.map(line => ({ ...line, points: line.points.map(move) })), terminals: drawn.terminals.map(move),
          fontSize: F, step: L, radius: m.radius, transferRadius: m.transferRadius, lineWidth: m.lineWidth, markWidth: m.markWidth, corner: Math.min(F * .9, L * .45), legend,
        }
      }
      // 넘치면 넘친 만큼 간격을 줄이고, 남는데 겹치면 남는 만큼 넓혀 본다.
      if (fit < 1) L *= fit * .98
      else if (fit > 1.02) L *= Math.min(fit, 1.3)
      else break
    }
  }
  if (widest > content.width) throw Error('역명이 너무 길어 전체 노선도에 담을 수 없습니다. 이름을 줄이거나 더 큰 이미지 크기를 선택해 주세요.')
  throw Error('역이나 환승 정보가 많아 이 크기의 전체 노선도에 담을 수 없습니다. 고해상도 또는 다른 이미지 크기를 선택해 주세요.')
}
