import type { Coordinate } from '../types'
import { CURVE_FLATNESS_METRES } from './alignment'
import scope from '../data/coverage-scope.json'
import sourceBoundary from '../data/source-boundary.json'
import { coverageContains, coverageContainsSegment } from './coverageScope'
import type { Coverage } from '../types'

/**
 * 도로 참고 선형(#59). 고정 OSM 추출의 주요도로(primary/secondary/tertiary 및 각 _link)만으로 만든
 * 정적 그래프 타일을 버튼을 눌렀을 때만 읽어, 선택 구간의 두 앵커 사이 거리 기반 경로를 찾는다.
 * 일방통행·통행허가·폭·고도·철도 곡률을 반영하지 않으며 철도 설계 적합·공식 선형이 아니다.
 */
export const ROAD_LIMITS = {
  // 앵커 근처 도로 탐색 반경. 결과는 곡선의 안내선으로만 쓰므로(#114) 100m에서 넓혔다.
  snapMetres: 300,
  maxTiles: 25,
  maxBodyBytes: 4 * 1024 * 1024,
  maxIndexBytes: 1024 * 1024,
  maxNodes: 100_000,
  maxEdges: 200_000,
  maxExpansions: 100_000,
  maxQueue: 200_000,
  timeoutMs: 10_000,
  bboxMargin: 0.01,
  cacheTiles: 64,
  concurrency: 4,
  yieldEvery: 2_000,
  maxCells: 400,
  maxRawPathPoints: 20_000,
} as const
export type RoadLimits = { -readonly [K in keyof typeof ROAD_LIMITS]: number }

export const ROAD_KINDS = ['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link'] as const
export const ROAD_SOURCE_SHA256 = '7ca21942bb70064b12fa4b619d1bc123a99223bd3a8a207998691ef9bf0600ff'
export const ROAD_BBOX = scope.bbox as [number, number, number, number]
/** 생성기(scripts/build_roads.py)와 정확히 같은 격자만 받는다. */
export const ROAD_ORIGIN = scope.origin as Coordinate
export const ROAD_TILE_SIZE = scope.tileSize
const ROAD_COVERAGE = { bbox: ROAD_BBOX, sourceBoundary } as unknown as Coverage
const EDGE_FIELDS = ['wayId', 'segment', 'fromNode', 'toNode', 'kind', 'bridge', 'tunnel', 'layer', 'shape']
const NODE_FIELDS = ['id', 'lonE6', 'latE6']
const SCALE = 1_000_000
const METRES_PER_DEGREE = 6371000 * Math.PI / 180

export class RoadRouteError extends Error {}
const fail = (message: string): never => { throw new RoadRouteError(message) }

export type RoadTileMeta = { edges: number; nodes: number; bytes: number; sha256: string }
export type RoadIndex = { schemaVersion: 1; kind: 'road-reference'; bbox: [number, number, number, number]; origin: Coordinate; tileSize: number; sourceName: string; sourceUrl: string; sourceDate: string; sourceSha256: string; license: string; roadKinds: string[]; coordinateScale: number; tiles: Record<string, RoadTileMeta> }
/** [wayId, segment, fromNode, toNode, kind, bridge, tunnel, layer, shape(내부점 microdegree 차분)] */
export type RoadEdgeRow = [number, number, number, number, number, number, number, number, number[]]
export type RoadTile = { nodes: [number, number, number][]; edges: RoadEdgeRow[] }

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const safeId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0
const int = (value: unknown): value is number => Number.isSafeInteger(value)
export const ROAD_TILE_KEY = /^(0|[1-9]\d{0,5})_(0|[1-9]\d{0,5})$/

export function parseRoadIndex(value: unknown): RoadIndex {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.kind !== 'road-reference') fail('도로 색인 종류나 버전이 다릅니다.')
  const data = value as Record<string, unknown>
  const { bbox, origin, tileSize, tiles } = data
  if (data.coverageMode !== 'observed-features-only' || JSON.stringify(data.scope) !== JSON.stringify(scope)) fail('도로 색인 범위 정보가 올바르지 않습니다.')
  if (JSON.stringify(bbox) !== JSON.stringify(ROAD_BBOX) || JSON.stringify(origin) !== JSON.stringify(ROAD_ORIGIN) || tileSize !== ROAD_TILE_SIZE) fail('도로 색인 범위나 격자가 올바르지 않습니다.')
  if (typeof data.sourceName !== 'string' || typeof data.sourceUrl !== 'string' || !/^https:\/\//.test(data.sourceUrl) || typeof data.sourceDate !== 'string' || data.sourceSha256 !== ROAD_SOURCE_SHA256 || data.license !== 'ODbL-1.0') fail('도로 색인 원천 정보가 올바르지 않습니다.')
  if (JSON.stringify(data.roadKinds) !== JSON.stringify(ROAD_KINDS) || JSON.stringify(data.edgeFields) !== JSON.stringify(EDGE_FIELDS) || JSON.stringify(data.nodeFields) !== JSON.stringify(NODE_FIELDS) || data.coordinateScale !== SCALE) fail('도로 색인 형식이 지원되지 않습니다.')
  if (!isRecord(tiles)) fail('도로 색인 타일 목록이 올바르지 않습니다.')
  for (const [key, meta] of Object.entries(tiles as Record<string, unknown>)) {
    if (!ROAD_TILE_KEY.test(key) || !isRecord(meta) || !int(meta.edges) || !int(meta.nodes) || !int(meta.bytes) || (meta.bytes as number) <= 0 || typeof meta.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(meta.sha256)) fail(`도로 색인 타일 ${key} 항목이 올바르지 않습니다.`)
  }
  return data as unknown as RoadIndex
}

/** 타일 내용 검증: 노드 safe integer ID·WGS84 좌표, edge 양끝 노드 존재, 도로 종류, 내부점 차분 쌍. */
export function parseRoadTile(value: unknown, key: string, meta: RoadTileMeta): RoadTile {
  if (!isRecord(value) || value.schemaVersion !== 1 || value.tile !== key || !Array.isArray(value.nodes) || !Array.isArray(value.edges)) fail(`도로 타일 ${key} 형식이 올바르지 않습니다.`)
  const data = value as { nodes: unknown[]; edges: unknown[] }
  if (data.nodes.length !== meta.nodes || data.edges.length !== meta.edges) fail(`도로 타일 ${key} 항목 수가 색인과 다릅니다.`)
  const ids = new Set<number>()
  for (const node of data.nodes) {
    if (!Array.isArray(node) || node.length !== 3 || !safeId(node[0]) || !int(node[1]) || !int(node[2]) || Math.abs(node[1]) > 180 * SCALE || Math.abs(node[2]) > 90 * SCALE) fail(`도로 타일 ${key} 노드가 올바르지 않습니다.`)
    ids.add((node as number[])[0])
  }
  for (const edge of data.edges) {
    if (!Array.isArray(edge) || edge.length !== 9 || !safeId(edge[0]) || !int(edge[1]) || edge[1] < 0 || !ids.has(edge[2]) || !ids.has(edge[3]) || !int(edge[4]) || edge[4] < 0 || edge[4] >= ROAD_KINDS.length || ![0, 1].includes(edge[5]) || ![0, 1].includes(edge[6]) || !int(edge[7]) || !Array.isArray(edge[8]) || edge[8].length % 2 !== 0 || !edge[8].every(int)) fail(`도로 타일 ${key} 도로 구간이 올바르지 않습니다.`)
  }
  return data as unknown as RoadTile
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

export type ByteBudget = { remaining: number }
const abortError = () => new RoadRouteError('도로 경로 찾기를 취소했습니다.')
export const isRoadAbort = (error: unknown, signal?: AbortSignal) => !!signal?.aborted || (error instanceof Error && error.name === 'AbortError')

/**
 * 응답 본문을 실제로 읽은 바이트로 센다(Content-Length 같은 헤더 값은 믿지 않는다).
 * 청크마다 이 응답의 상한(limit)과, 동시 요청이 함께 쓰는 공유 예산(budget)에서 즉시 차감해 넘는 순간 중단한다.
 */
export async function readBody(response: Response, limit: number, overMessage: string, budget: ByteBudget = { remaining: limit }): Promise<Uint8Array> {
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    budget.remaining -= bytes.byteLength
    if (bytes.byteLength > limit || budget.remaining < 0) fail(overMessage)
    return bytes
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    budget.remaining -= value.byteLength
    if (total > limit || budget.remaining < 0) { await reader.cancel().catch(() => {}); fail(overMessage) }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength }
  return bytes
}

type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>

/** 바깥 취소와 10초 타임아웃을 함께 거는 fetch. */
async function fetchWithTimeout(fetcher: Fetcher, url: string, signal: AbortSignal, timeoutMs: number, read: (response: Response) => Promise<Uint8Array>): Promise<Uint8Array> {
  if (signal.aborted) throw abortError()
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs)
  const forward = () => controller.abort()
  signal.addEventListener('abort', forward, { once: true })
  try {
    const response = await fetcher(url, { signal: controller.signal })
    if (!response.ok) fail(`도로 자료를 읽지 못했습니다(HTTP ${response.status}).`)
    return await read(response)
  } catch (error) {
    if (signal.aborted) throw abortError()
    if (timedOut) throw new RoadRouteError('도로 자료 응답이 10초 안에 오지 않았습니다. 잠시 뒤 다시 시도해 주세요.')
    throw error instanceof RoadRouteError ? error : new RoadRouteError('도로 자료를 읽지 못했습니다. 네트워크 상태를 확인해 주세요.')
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', forward)
  }
}

/** 도로 색인·타일 지연 로드와 캐시. 초기 필수 로딩과 분리되어 적용 버튼을 누를 때만 불린다. */
export class RoadTileStore {
  private index: RoadIndex | null = null
  private cache = new Map<string, RoadTile>()
  constructor(private fetcher: Fetcher = (url, init) => fetch(url, init), private base = `${import.meta.env.BASE_URL}data/roads/`, private limits: RoadLimits = { ...ROAD_LIMITS }) {}

  get cachedTiles(): number { return this.cache.size }

  async loadIndex(signal: AbortSignal): Promise<RoadIndex> {
    if (this.index) return this.index
    const bytes = await fetchWithTimeout(this.fetcher, `${this.base}index.json`, signal, this.limits.timeoutMs, response => readBody(response, this.limits.maxIndexBytes, '도로 색인이 허용 크기를 넘습니다.'))
    let value: unknown
    try { value = JSON.parse(new TextDecoder().decode(bytes)) } catch { fail('도로 색인 JSON이 올바르지 않습니다.') }
    return this.index = parseRoadIndex(value)
  }

  /**
   * 선택 영역의 타일을 읽는다. 요청 타일 수·응답 본문 합·hash 를 검증하고, 늦게 끝난 요청이라도 캐시는 상한을 지킨다.
   * 본문 합은 색인 bytes 로 먼저 예약하고, 각 응답은 자기 bytes 를 넘는 순간, 공유 예산은 청크마다 차감해 넘는 순간 중단한다.
   * 타일 하나가 실패하면 내부 취소로 나머지 요청도 멈춘다.
   */
  async loadTiles(index: RoadIndex, keys: string[], signal: AbortSignal): Promise<RoadTile[]> {
    if (keys.length > this.limits.maxTiles) fail(`선택 구간이 너무 깁니다(도로 타일 ${keys.length}개, 상한 ${this.limits.maxTiles}개). 점을 추가해 구간을 나눠 주세요.`)
    const overMessage = '도로 자료 응답 합계가 4MiB를 넘습니다. 구간을 나눠 주세요.'
    const results = new Map<string, RoadTile>()
    const missing = keys.filter(key => { const hit = this.cache.get(key); if (hit) { this.touch(key, hit); results.set(key, hit) } return !hit })
    if (missing.reduce((sum, key) => sum + index.tiles[key].bytes, 0) > this.limits.maxBodyBytes) fail(overMessage)
    const budget: ByteBudget = { remaining: this.limits.maxBodyBytes }
    if (signal.aborted) throw abortError()
    const inner = new AbortController()
    const forward = () => inner.abort()
    signal.addEventListener('abort', forward, { once: true })
    let cursor = 0
    const worker = async () => {
      while (cursor < missing.length) {
        if (inner.signal.aborted) throw abortError()
        const key = missing[cursor++]
        const meta = index.tiles[key]
        const bytes = await fetchWithTimeout(this.fetcher, `${this.base}${key}.json`, inner.signal, this.limits.timeoutMs, response => readBody(response, meta.bytes, `도로 타일 ${key}의 크기가 색인과 다릅니다.`, budget))
        if (budget.remaining < 0) fail(overMessage)
        if (bytes.byteLength !== meta.bytes || await sha256Hex(bytes) !== meta.sha256) fail(`도로 타일 ${key}의 크기나 해시가 색인과 다릅니다.`)
        if (inner.signal.aborted) throw abortError()
        let value: unknown
        try { value = JSON.parse(new TextDecoder().decode(bytes)) } catch { fail(`도로 타일 ${key} JSON이 올바르지 않습니다.`) }
        const tile = parseRoadTile(value, key, meta)
        results.set(key, tile)
        this.touch(key, tile)
      }
    }
    try {
      await Promise.all(Array.from({ length: Math.min(this.limits.concurrency, missing.length) }, () => worker().catch(error => { inner.abort(); throw error })))
    } catch (error) {
      if (signal.aborted) throw abortError()
      throw error
    } finally {
      signal.removeEventListener('abort', forward)
    }
    return keys.map(key => results.get(key)!)
  }

  private touch(key: string, tile: RoadTile) {
    this.cache.delete(key)
    this.cache.set(key, tile)
    while (this.cache.size > this.limits.cacheTiles) this.cache.delete(this.cache.keys().next().value!)
  }
}

export type Bbox = [number, number, number, number]
export function selectionBbox(a: Coordinate, b: Coordinate, margin: number = ROAD_LIMITS.bboxMargin): Bbox {
  return [Math.min(a[0], b[0]) - margin, Math.min(a[1], b[1]) - margin, Math.max(a[0], b[0]) + margin, Math.max(a[1], b[1]) + margin]
}
/** bbox 와 겹치는 격자 중 색인에 실제 타일이 있는 키(빈 격자는 요청하지 않는다). 격자 수가 상한을 넘으면 순회하지 않는다. */
export function bboxTileKeys(index: Pick<RoadIndex, 'origin' | 'tileSize' | 'tiles'>, bbox: Bbox, maxCells: number = ROAD_LIMITS.maxCells): string[] {
  const x0 = Math.floor((bbox[0] - index.origin[0]) / index.tileSize), x1 = Math.floor((bbox[2] - index.origin[0]) / index.tileSize)
  const y0 = Math.floor((bbox[1] - index.origin[1]) / index.tileSize), y1 = Math.floor((bbox[3] - index.origin[1]) / index.tileSize)
  const cells = (x1 - x0 + 1) * (y1 - y0 + 1)
  if (!Number.isFinite(cells) || cells > maxCells) fail(`선택 구간이 너무 깁니다(도로 격자 ${Number.isFinite(cells) ? cells : '?'}칸, 상한 ${maxCells}칸). 점을 추가해 구간을 나눠 주세요.`)
  const keys: string[] = []
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) if (index.tiles[`${x}_${y}`]) keys.push(`${x}_${y}`)
  return keys
}

type Edge = { id: string; from: number; to: number; points: Coordinate[]; cumulative: number[]; length: number }
export type RoadGraph = { nodes: Map<number, Coordinate>; edges: Edge[]; adjacency: Map<number, number[]> }
type Metric = { x: number; y: number }

const metricOf = (latitude: number): Metric => ({ x: METRES_PER_DEGREE * Math.cos(latitude * Math.PI / 180), y: METRES_PER_DEGREE })
const distance = (m: Metric, a: Coordinate, b: Coordinate) => Math.hypot((a[0] - b[0]) * m.x, (a[1] - b[1]) * m.y)

/** 여러 타일을 하나의 그래프로 합친다. 타일마다 복제된 원 edge 는 (way, segment) ID 로 한 번만 넣는다. */
export function buildRoadGraph(tiles: RoadTile[], metric: Metric, limits: Pick<RoadLimits, 'maxNodes' | 'maxEdges'> = ROAD_LIMITS): RoadGraph {
  const nodes = new Map<number, Coordinate>()
  for (const tile of tiles) for (const [id, lon, lat] of tile.nodes) if (!nodes.has(id)) {
    nodes.set(id, [lon / SCALE, lat / SCALE])
    if (nodes.size > limits.maxNodes) fail(`도로 그래프가 너무 큽니다(노드 상한 ${limits.maxNodes.toLocaleString('ko-KR')}개). 구간을 나눠 주세요.`)
  }
  const seen = new Set<string>()
  const edges: Edge[] = []
  const adjacency = new Map<number, number[]>()
  const link = (node: number, edge: number) => { const list = adjacency.get(node); if (list) list.push(edge); else adjacency.set(node, [edge]) }
  for (const tile of tiles) for (const [way, segment, from, to, , , , , shape] of tile.edges) {
    const id = `${way}:${segment}`
    if (seen.has(id)) continue
    seen.add(id)
    if (edges.length >= limits.maxEdges) fail(`도로 그래프가 너무 큽니다(구간 상한 ${limits.maxEdges.toLocaleString('ko-KR')}개). 구간을 나눠 주세요.`)
    const start = nodes.get(from)!, end = nodes.get(to)!
    const points: Coordinate[] = [start]
    let lon = Math.round(start[0] * SCALE), lat = Math.round(start[1] * SCALE)
    for (let i = 0; i < shape.length; i += 2) { lon += shape[i]; lat += shape[i + 1]; points.push([lon / SCALE, lat / SCALE]) }
    points.push(end)
    const cumulative = [0]
    for (let i = 1; i < points.length; i++) cumulative.push(cumulative[i - 1] + distance(metric, points[i - 1], points[i]))
    edges.push({ id, from, to, points, cumulative, length: cumulative[cumulative.length - 1] })
    link(from, edges.length - 1)
    if (to !== from) link(to, edges.length - 1)
  }
  return { nodes, edges, adjacency }
}

export type Projection = { edge: number; offset: number; point: Coordinate; distance: number }
/** 가장 가까운 원 edge 위 투영점(같은 거리면 먼저 나온 edge). */
export function projectToRoad(graph: RoadGraph, point: Coordinate, metric: Metric): Projection | null {
  let best: Projection | null = null
  graph.edges.forEach((edge, index) => {
    for (let i = 1; i < edge.points.length; i++) {
      const a = edge.points[i - 1], b = edge.points[i]
      const dx = (b[0] - a[0]) * metric.x, dy = (b[1] - a[1]) * metric.y
      const px = (point[0] - a[0]) * metric.x, py = (point[1] - a[1]) * metric.y
      const length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (!best || d < best.distance) best = { edge: index, offset: edge.cumulative[i - 1] + t * (edge.cumulative[i] - edge.cumulative[i - 1]), point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], distance: d }
    }
  })
  return best
}

/** edge 위 두 거리 사이의 점열(역방향 허용). 양끝은 정확한 보간점이다. */
export function edgeSlice(edge: Edge, from: number, to: number): Coordinate[] {
  const at = (offset: number): Coordinate => {
    const clamped = Math.max(0, Math.min(edge.length, offset))
    let i = 1
    while (i < edge.points.length - 1 && edge.cumulative[i] < clamped) i++
    const span = edge.cumulative[i] - edge.cumulative[i - 1]
    const t = span ? (clamped - edge.cumulative[i - 1]) / span : 0
    const a = edge.points[i - 1], b = edge.points[i]
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
  }
  const low = Math.min(from, to), high = Math.max(from, to)
  const inner = edge.points.filter((_point, i) => edge.cumulative[i] > low && edge.cumulative[i] < high)
  const points = [at(low), ...inner, at(high)]
  return from <= to ? points : points.reverse()
}

class MinHeap {
  private items: [number, number][] = []
  get size() { return this.items.length }
  push(item: [number, number]) {
    const items = this.items
    items.push(item)
    let i = items.length - 1
    while (i > 0) { const parent = (i - 1) >> 1; if (items[parent][0] <= items[i][0]) break; [items[parent], items[i]] = [items[i], items[parent]]; i = parent }
  }
  pop(): [number, number] | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length && last) {
      items[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i
        if (l < items.length && items[l][0] < items[m][0]) m = l
        if (r < items.length && items[r][0] < items[m][0]) m = r
        if (m === i) break;
        [items[m], items[i]] = [items[i], items[m]]
        i = m
      }
    }
    return top
  }
}

const yieldToLoop = () => new Promise<void>(resolve => setTimeout(resolve, 0))
const inside = (bbox: Bbox, point: Coordinate) => point[0] >= bbox[0] && point[0] <= bbox[2] && point[1] >= bbox[1] && point[1] <= bbox[3]
const samePoint = (a: Coordinate, b: Coordinate) => a[0] === b[0] && a[1] === b[1]

/**
 * 두 투영점 사이 최단 거리 경로(양방향 Dijkstra 아님, 단방향 + 상한). 선택 영역 bbox 밖 노드는 펼치지 않는다.
 * 같은 edge 위 두 점은 그 edge 안의 직접 경로도 후보로 비교한다. 주기적으로 이벤트 루프에 양보해 취소를 허용한다.
 */
export async function shortestRoadPath(graph: RoadGraph, start: Projection, end: Projection, bbox: Bbox, signal: AbortSignal, limits: Pick<RoadLimits, 'maxExpansions' | 'maxQueue' | 'yieldEvery'> = ROAD_LIMITS): Promise<Coordinate[] | null> {
  const startEdge = graph.edges[start.edge], endEdge = graph.edges[end.edge]
  let best = Infinity
  let bestPath: (() => Coordinate[]) | null = null
  if (start.edge === end.edge) {
    best = Math.abs(end.offset - start.offset)
    bestPath = () => edgeSlice(startEdge, start.offset, end.offset)
  }
  const dist = new Map<number, number>()
  const prev = new Map<number, { edge: number; node: number } | null>()
  const heap = new MinHeap()
  const seed = (node: number, cost: number) => {
    if (cost < (dist.get(node) ?? Infinity)) { dist.set(node, cost); prev.set(node, null); heap.push([cost, node]) }
  }
  seed(startEdge.from, start.offset)
  seed(startEdge.to, startEdge.length - start.offset)
  const tail = (node: number) => node === endEdge.from && node === endEdge.to ? Math.min(end.offset, endEdge.length - end.offset) : node === endEdge.from ? end.offset : node === endEdge.to ? endEdge.length - end.offset : Infinity
  const startSlice = (node: number) => edgeSlice(startEdge, start.offset, node === startEdge.from && (node !== startEdge.to || start.offset <= startEdge.length - start.offset) ? 0 : startEdge.length)
  const endSlice = (node: number) => edgeSlice(endEdge, node === endEdge.from && (node !== endEdge.to || end.offset <= endEdge.length - end.offset) ? 0 : endEdge.length, end.offset)
  const settled = new Set<number>()
  let expansions = 0
  while (heap.size) {
    const [cost, node] = heap.pop()!
    if (settled.has(node) || cost > (dist.get(node) ?? Infinity)) continue
    if (cost >= best) break
    settled.add(node)
    if (++expansions > limits.maxExpansions) fail(`도로 탐색 상한(${limits.maxExpansions.toLocaleString('ko-KR')}회)을 넘었습니다. 구간을 나눠 주세요.`)
    if (expansions % limits.yieldEvery === 0) { await yieldToLoop(); if (signal.aborted) throw abortError() }
    const total = cost + tail(node)
    if (total < best) {
      best = total
      const reached = node
      bestPath = () => {
        const chain: { edge: number; node: number }[] = []
        let cursor = reached
        for (let step = prev.get(cursor); step; step = prev.get(cursor)) { chain.push(step); cursor = step.node }
        const points: Coordinate[] = [...startSlice(cursor)]
        let at = cursor
        for (const step of chain.reverse()) {
          const edge = graph.edges[step.edge]
          const forward = edge.from === at
          const shape = forward ? edge.points : [...edge.points].reverse()
          points.push(...shape.slice(1))
          at = forward ? edge.to : edge.from
        }
        points.push(...endSlice(reached).slice(1))
        return points
      }
    }
    for (const edgeIndex of graph.adjacency.get(node) ?? []) {
      const edge = graph.edges[edgeIndex]
      const next = edge.from === node ? edge.to : edge.from
      const point = graph.nodes.get(next)!
      if (!inside(bbox, point)) continue
      const nextCost = cost + edge.length
      if (nextCost < (dist.get(next) ?? Infinity)) {
        dist.set(next, nextCost)
        prev.set(next, { edge: edgeIndex, node })
        heap.push([nextCost, next])
        if (heap.size > limits.maxQueue) fail('도로 탐색 대기열 상한을 넘었습니다. 구간을 나눠 주세요.')
      }
    }
  }
  return bestPath ? bestPath() : null
}

/** Douglas-Peucker 단순화(미터 기준, 양끝 보존). 도로 형상을 샘플링 평탄도 기준만큼만 줄인다. */
export function simplifyPath(points: Coordinate[], metric: Metric, tolerance: number = CURVE_FLATNESS_METRES): Coordinate[] {
  if (points.length <= 2) return points.slice()
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const a = points[first], b = points[last]
    const dx = (b[0] - a[0]) * metric.x, dy = (b[1] - a[1]) * metric.y, length = dx * dx + dy * dy
    let worst = -1, index = -1
    for (let i = first + 1; i < last; i++) {
      const px = (points[i][0] - a[0]) * metric.x, py = (points[i][1] - a[1]) * metric.y
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0
      const d = Math.hypot(px - t * dx, py - t * dy)
      if (d > worst) { worst = d; index = i }
    }
    if (worst > tolerance) { keep[index] = 1; stack.push([first, index], [index, last]) }
  }
  return points.filter((_point, i) => keep[i])
}

export type RoadPhase = 'index' | 'tiles' | 'search'

/**
 * 선택 구간 두 앵커 사이 도로 참고 경로. 결과 양끝은 원 앵커와 정확히 같고, 앵커와 투영점 사이(100m 이내) 보조 직선을 포함한다.
 * 실패는 RoadRouteError(원본 보존 안내), 취소는 signal 로 판별한다.
 */
export async function findRoadPath(store: RoadTileStore, a: Coordinate, b: Coordinate, signal: AbortSignal, onPhase: (phase: RoadPhase) => void = () => {}, limits: RoadLimits = { ...ROAD_LIMITS }): Promise<Coordinate[]> {
  if (samePoint(a, b)) fail('두 앵커가 같은 위치라 도로 경로를 찾을 수 없습니다.')
  if (!coverageContains(a, ROAD_COVERAGE) || !coverageContains(b, ROAD_COVERAGE)) fail('대한민국 원천 추출 자료 범위 밖의 구간입니다.')
  onPhase('index')
  const index = await store.loadIndex(signal)
  const bbox = selectionBbox(a, b, limits.bboxMargin)
  const keys = bboxTileKeys(index, bbox, limits.maxCells)
  if (!keys.length) fail('선택 구간 주변에 주요 도로 자료가 없습니다. 원본을 유지합니다.')
  onPhase('tiles')
  const tiles = await store.loadTiles(index, keys, signal)
  if (signal.aborted) throw abortError()
  onPhase('search')
  const metric = metricOf((a[1] + b[1]) / 2)
  const graph = buildRoadGraph(tiles, metric, limits)
  const start = projectToRoad(graph, a, metric), end = projectToRoad(graph, b, metric)
  if (!start || start.distance > limits.snapMetres || !end || end.distance > limits.snapMetres) fail(`앵커 ${limits.snapMetres}m 안에 주요 도로가 없습니다. 앵커를 도로 가까이 옮기거나 구간을 나눠 주세요.`)
  await yieldToLoop()
  if (signal.aborted) throw abortError()
  const route = await shortestRoadPath(graph, start!, end!, bbox, signal, limits)
  if (!route) fail('선택 구간 주변 주요 도로망에서 이어진 경로를 찾지 못했습니다(도로망 단절 또는 선택 영역 밖 우회 필요). 원본을 유지합니다. 구간을 나눠 보세요.')
  if (route!.length > limits.maxRawPathPoints) fail('찾은 도로 경로의 점이 너무 많습니다. 원본을 유지합니다. 구간을 나눠 주세요.')
  const raw = [a, ...route!, b]
  const deduped = raw.filter((point, i) => i === 0 || !samePoint(point, raw[i - 1]))
  if (deduped.slice(1).some((point, i) => !coverageContainsSegment(deduped[i], point, ROAD_COVERAGE))) fail('찾은 도로 경로가 원천 자료 범위를 벗어납니다. 구간을 나눠 주세요.')
  const simplified = simplifyPath(deduped, metric)
  if (simplified.slice(1).some((point, i) => !coverageContainsSegment(simplified[i], point, ROAD_COVERAGE))) fail('찾은 도로 경로가 원천 자료 범위를 벗어납니다. 구간을 나눠 주세요.')
  simplified[0] = [a[0], a[1]]
  simplified[simplified.length - 1] = [b[0], b[1]]
  return simplified.length >= 2 ? simplified : [[a[0], a[1]], [b[0], b[1]]]
}
