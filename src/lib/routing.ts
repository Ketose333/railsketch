import type { Coordinate, LineGeometry } from '../types'

/**
 * routing-network.json schemaVersion 1(docs/api-contract.md 「전국 확장 준비」 절).
 * 탑승 연결은 검증된 pattern 의 정차 순서와 rideEdges 로만 만든다. 같은 역명, 근접 좌표, 평면 교차, 같은 색이나
 * 같은 serviceId 는 연결 근거가 아니다. 다른 역 ID 사이 환승은 transfers, 다른 pattern 사이 무환승 전환은
 * continuations 에 명시된 경우에만 허용한다.
 */
export type RoutingSource = { sourceName: string; sourceUrl: string; sourceDate: string | null }
export type RoutingService = { id: string; name: string; lineIds: string[] }
/** 한 방향의 연속 탑승 경로. 같은 pattern 안에서 시설(신선·기존선)이 바뀌어도 환승이 아니다. */
export type RoutingPattern = RoutingSource & { id: string; serviceId: string; lineIds: string[]; stopStationIds: string[] }
/** pattern 정차역 i → i+1 의 방향 있는 물리 선로 이용. */
export type RideEdge = { id: string; patternId: string; fromStationId: string; toStationId: string; trackSegmentIds: string[]; lengthM: number; geometry: LineGeometry }
/** 서로 다른 역 ID 사이의 명시적 환승 근거(양방향). 같은 역 ID 에 서는 pattern 끼리는 근거 없이 환승할 수 있다. */
export type RoutingTransfer = RoutingSource & { id: string; fromStationId: string; toStationId: string }
/** stationId 에서 fromPatternId 열차가 그대로 toPatternId 로 이어지는 명시적 직결 근거(방향 있음). */
export type RoutingContinuation = RoutingSource & { id: string; stationId: string; fromPatternId: string; toPatternId: string }
export type RoutingNetwork = {
  schemaVersion: 1
  dataVersion: string
  services: RoutingService[]
  patterns: RoutingPattern[]
  rideEdges: RideEdge[]
  transfers: RoutingTransfer[]
  continuations: RoutingContinuation[]
  supportedStationIds: string[]
  unsupportedStations: { stationId: string; reason: string }[]
  sources: RoutingSource[]
}

export type LegEntry = { kind: 'start' } | { kind: 'transfer'; fromStationId: string; transferId?: string } | { kind: 'continuation'; continuationId: string }
export type RouteLeg = { patternId: string; serviceId: string; lineIds: string[]; entry: LegEntry; stationIds: string[]; edgeIds: string[]; lengthM: number; geometry: LineGeometry }
export type RouteSearchResult =
  | { status: 'found'; transfers: number; lengthM: number; edgeCount: number; legs: RouteLeg[]; dataVersion: string }
  | { status: 'same_station' }
  | { status: 'unsupported'; stationIds: string[]; reasons: string[] }
  | { status: 'insufficient'; reason: string }
  | { status: 'disconnected' }
  | { status: 'limit'; expanded: number }
  | { status: 'cancelled' }

export type RouteSearchOptions = { maxExpansions?: number; signal?: AbortSignal }
export const DEFAULT_MAX_EXPANSIONS = 200_000

type ObjectValue = Record<string, unknown>
const record = (value: unknown): value is ObjectValue => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every(text)
const coordinate = (value: unknown): value is Coordinate => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite)
const geometry = (value: unknown): value is LineGeometry => record(value) && value.type === 'LineString' && Array.isArray(value.coordinates) && value.coordinates.length >= 2 && value.coordinates.every(coordinate)
const source = (value: ObjectValue): boolean => text(value.sourceName) && text(value.sourceUrl) && /^https?:\/\//i.test(value.sourceUrl) && (value.sourceDate === null || text(value.sourceDate))

/** 형식과 참조 무결성을 검사한다. 오류가 하나라도 있으면 탐색하지 않고 자료 불충분으로 처리한다. */
export function validateRoutingNetwork(value: unknown): string[] {
  if (!record(value)) return ['routing-network: 객체가 아닙니다.']
  const errors: string[] = []
  const fail = (message: string) => { if (errors.length < 50) errors.push(message) }
  if (value.schemaVersion !== 1) fail('schemaVersion 은 1 이어야 합니다.')
  if (!text(value.dataVersion)) fail('dataVersion 이 없습니다.')
  for (const key of ['services', 'patterns', 'rideEdges', 'transfers', 'continuations', 'supportedStationIds', 'unsupportedStations', 'sources']) if (!Array.isArray(value[key])) fail(`${key} 배열이 없습니다.`)
  if (errors.length) return errors
  const network = value as unknown as RoutingNetwork
  const unique = (kind: string, ids: unknown[]) => {
    const seen = new Set<unknown>()
    for (const id of ids) { if (!text(id)) fail(`${kind}: id 가 비었습니다.`); else if (seen.has(id)) fail(`${kind}: 중복 id ${id}`); seen.add(id) }
  }
  unique('services', network.services.map(item => record(item) ? item.id : undefined))
  unique('patterns', network.patterns.map(item => record(item) ? item.id : undefined))
  unique('rideEdges', network.rideEdges.map(item => record(item) ? item.id : undefined))
  unique('transfers', network.transfers.map(item => record(item) ? item.id : undefined))
  unique('continuations', network.continuations.map(item => record(item) ? item.id : undefined))
  if (!texts(network.supportedStationIds)) fail('supportedStationIds 형식이 올바르지 않습니다.')
  const supported = new Set(network.supportedStationIds)
  for (const item of network.unsupportedStations) {
    if (!record(item) || !text(item.stationId) || !text(item.reason)) fail('unsupportedStations 항목 형식이 올바르지 않습니다.')
    else if (supported.has(item.stationId)) fail(`${item.stationId}: 지원역과 미지원역에 함께 있습니다.`)
  }
  for (const item of network.sources) if (!record(item) || !source(item)) fail('sources 항목 형식이 올바르지 않습니다.')
  const services = new Set(network.services.map(item => item.id))
  for (const item of network.services) if (!record(item) || !text(item.name) || !texts(item.lineIds)) fail(`${String(item?.id)}: service 형식이 올바르지 않습니다.`)
  const patterns = new Map<string, RoutingPattern>()
  for (const item of network.patterns) {
    if (!record(item) || !source(item) || !texts(item.lineIds) || !texts(item.stopStationIds) || item.stopStationIds.length < 2) { fail(`${String(item?.id)}: pattern 형식이 올바르지 않습니다.`); continue }
    if (!services.has(item.serviceId)) fail(`${item.id}: 알 수 없는 serviceId ${item.serviceId}`)
    for (const station of item.stopStationIds) if (!supported.has(station)) fail(`${item.id}: 지원역 목록에 없는 정차역 ${station}`)
    item.stopStationIds.forEach((station, index) => { if (index && station === item.stopStationIds[index - 1]) fail(`${item.id}: 같은 역이 연속 정차합니다.`) })
    patterns.set(item.id, item)
  }
  const covered = new Map<string, Set<number>>()
  for (const item of network.rideEdges) {
    if (!record(item) || !texts(item.trackSegmentIds) || !item.trackSegmentIds.length || !Number.isFinite(item.lengthM) || item.lengthM <= 0 || !geometry(item.geometry)) { fail(`${String(item?.id)}: rideEdge 형식이 올바르지 않습니다.`); continue }
    const pattern = patterns.get(item.patternId)
    if (!pattern) { fail(`${item.id}: 알 수 없는 patternId ${item.patternId}`); continue }
    const indices = pattern.stopStationIds.flatMap((station, index) => station === item.fromStationId && pattern.stopStationIds[index + 1] === item.toStationId ? [index] : [])
    if (!indices.length) { fail(`${item.id}: ${pattern.id} 의 연속 정차 순서가 아닙니다.`); continue }
    const done = covered.get(pattern.id) ?? new Set<number>()
    for (const index of indices) { if (done.has(index)) fail(`${item.id}: ${pattern.id} 구간 ${index} 에 edge 가 중복됩니다.`); done.add(index) }
    covered.set(pattern.id, done)
  }
  for (const pattern of patterns.values()) for (let index = 0; index < pattern.stopStationIds.length - 1; index++) {
    if (!covered.get(pattern.id)?.has(index)) fail(`${pattern.id}: ${pattern.stopStationIds[index]}→${pattern.stopStationIds[index + 1]} 탑승 edge 가 없습니다.`)
  }
  for (const item of network.transfers) {
    if (!record(item) || !source(item)) { fail(`${String(item?.id)}: transfer 출처가 없습니다.`); continue }
    if (!supported.has(item.fromStationId) || !supported.has(item.toStationId)) fail(`${item.id}: 지원역이 아닌 환승역`)
    if (item.fromStationId === item.toStationId) fail(`${item.id}: 같은 역 ID 환승은 근거 없이 허용되므로 transfer 로 두지 않습니다.`)
  }
  for (const item of network.continuations) {
    if (!record(item) || !source(item)) { fail(`${String(item?.id)}: continuation 출처가 없습니다.`); continue }
    const from = patterns.get(item.fromPatternId)
    const to = patterns.get(item.toPatternId)
    if (!from || !to || from === to) { fail(`${item.id}: continuation pattern 이 올바르지 않습니다.`); continue }
    if (!from.stopStationIds.includes(item.stationId) || !to.stopStationIds.includes(item.stationId)) fail(`${item.id}: 두 pattern 이 모두 서는 역이 아닙니다.`)
  }
  return errors
}

type Cost = [transfers: number, lengthM: number, edges: number]
type Move = { kind: 'start' } | { kind: 'ride'; edge: RideEdge } | { kind: 'transfer'; fromStationId: string; transferId?: string } | { kind: 'continuation'; continuationId: string }
/** fresh: 막 탑승해 아직 한 구간도 타지 않은 상태. 연속 환승으로 빈 탑승 구간이 생기지 않게 탑승만 허용한다. */
type State = { key: string; pattern: RoutingPattern; index: number; fresh: boolean; cost: Cost; previous?: State; move: Move }

const compare = (a: Cost, b: Cost) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
const stateKey = (pattern: string, index: number, fresh: boolean) => `${pattern}\u0000${index}\u0000${fresh ? 1 : 0}`

class Heap {
  private items: State[] = []
  get size() { return this.items.length }
  private less(a: State, b: State) { return compare(a.cost, b.cost) < 0 || compare(a.cost, b.cost) === 0 && a.key < b.key }
  push(state: State) {
    const items = this.items
    items.push(state)
    for (let i = items.length - 1; i > 0;) {
      const parent = (i - 1) >> 1
      if (!this.less(items[i], items[parent])) break
      ;[items[i], items[parent]] = [items[parent], items[i]]
      i = parent
    }
  }
  pop(): State | undefined {
    const items = this.items
    const top = items[0]
    const last = items.pop()
    if (items.length && last) {
      items[0] = last
      for (let i = 0; ;) {
        const left = i * 2 + 1, right = left + 1
        let smallest = i
        if (left < items.length && this.less(items[left], items[smallest])) smallest = left
        if (right < items.length && this.less(items[right], items[smallest])) smallest = right
        if (smallest === i) break
        ;[items[i], items[smallest]] = [items[smallest], items[i]]
        i = smallest
      }
    }
    return top
  }
}

function joinGeometry(edges: RideEdge[]): LineGeometry {
  const coordinates: Coordinate[] = []
  for (const edge of edges) for (const point of edge.geometry.coordinates) {
    const last = coordinates[coordinates.length - 1]
    if (!last || last[0] !== point[0] || last[1] !== point[1]) coordinates.push([point[0], point[1]])
  }
  return { type: 'LineString', coordinates }
}

function legsFrom(goal: State): RouteLeg[] {
  const chain: State[] = []
  for (let state: State | undefined = goal; state; state = state.previous) chain.unshift(state)
  const legs: RouteLeg[] = []
  const edges: RideEdge[][] = []
  for (const state of chain) {
    const station = state.pattern.stopStationIds[state.index]
    if (state.move.kind === 'ride') {
      const leg = legs[legs.length - 1]
      leg.stationIds.push(station)
      leg.edgeIds.push(state.move.edge.id)
      leg.lengthM += state.move.edge.lengthM
      edges[edges.length - 1].push(state.move.edge)
      continue
    }
    const entry: LegEntry = state.move.kind === 'start' ? { kind: 'start' }
      : state.move.kind === 'transfer' ? { kind: 'transfer', fromStationId: state.move.fromStationId, ...(state.move.transferId ? { transferId: state.move.transferId } : {}) }
      : { kind: 'continuation', continuationId: state.move.continuationId }
    legs.push({ patternId: state.pattern.id, serviceId: state.pattern.serviceId, lineIds: [...state.pattern.lineIds], entry, stationIds: [station], edgeIds: [], lengthM: 0, geometry: { type: 'LineString', coordinates: [] } })
    edges.push([])
  }
  return legs.map((leg, index) => ({ ...leg, geometry: joinGeometry(edges[index]) }))
}

/**
 * 출발역에서 도착역까지 (환승 횟수, 물리 선로 거리, edge 수) 사전식 최소 경로.
 * 초기 탑승은 환승으로 세지 않는다. 자료 미지원, 자료 불충분, 검증 그래프 단절, 탐색 상한, 취소를 구별한다.
 */
export function findMinTransferRoute(network: RoutingNetwork, fromStationId: string, toStationId: string, options: RouteSearchOptions = {}): RouteSearchResult {
  if (options.signal?.aborted) return { status: 'cancelled' }
  const errors = validateRoutingNetwork(network)
  if (errors.length) return { status: 'insufficient', reason: errors[0] }
  if (fromStationId === toStationId) return { status: 'same_station' }
  const supported = new Set(network.supportedStationIds)
  const unsupportedReasons = new Map(network.unsupportedStations.map(item => [item.stationId, item.reason]))
  const missing = [fromStationId, toStationId].filter(id => !supported.has(id))
  if (missing.length) return { status: 'unsupported', stationIds: missing, reasons: missing.map(id => unsupportedReasons.get(id) ?? '경로 탐색 자료에 없는 역입니다.') }

  const stops = new Map<string, { pattern: RoutingPattern; index: number }[]>()
  for (const pattern of network.patterns) pattern.stopStationIds.forEach((station, index) => {
    const list = stops.get(station) ?? []
    list.push({ pattern, index })
    stops.set(station, list)
  })
  for (const id of [fromStationId, toStationId]) if (!stops.has(id)) return { status: 'insufficient', reason: `${id}: 이 역에 서는 검증된 운행 pattern 이 없습니다.` }
  const patterns = new Map(network.patterns.map(pattern => [pattern.id, pattern]))
  const edges = new Map<string, RideEdge>()
  for (const edge of network.rideEdges) patterns.get(edge.patternId)!.stopStationIds.forEach((station, index, list) => {
    if (station === edge.fromStationId && list[index + 1] === edge.toStationId) edges.set(`${edge.patternId}\u0000${index}`, edge)
  })
  const walks = new Map<string, { stationId: string; transferId: string }[]>()
  for (const transfer of network.transfers) for (const [a, b] of [[transfer.fromStationId, transfer.toStationId], [transfer.toStationId, transfer.fromStationId]]) {
    const list = walks.get(a) ?? []
    list.push({ stationId: b, transferId: transfer.id })
    walks.set(a, list)
  }
  const continuations = new Map<string, RoutingContinuation[]>()
  for (const item of network.continuations) {
    const key = `${item.fromPatternId}\u0000${item.stationId}`
    continuations.set(key, [...continuations.get(key) ?? [], item])
  }

  const maxExpansions = options.maxExpansions ?? DEFAULT_MAX_EXPANSIONS
  const best = new Map<string, Cost>()
  const done = new Set<string>()
  const heap = new Heap()
  const offer = (pattern: RoutingPattern, index: number, fresh: boolean, cost: Cost, move: Move, previous?: State) => {
    const key = stateKey(pattern.id, index, fresh)
    const known = best.get(key)
    if (done.has(key) || known && compare(known, cost) <= 0) return
    best.set(key, cost)
    heap.push({ key, pattern, index, fresh, cost, move, previous })
  }
  for (const { pattern, index } of stops.get(fromStationId)!) offer(pattern, index, true, [0, 0, 0], { kind: 'start' })

  let expanded = 0
  while (heap.size) {
    const state = heap.pop()!
    if (done.has(state.key)) continue
    done.add(state.key)
    if (++expanded > maxExpansions) return { status: 'limit', expanded: maxExpansions }
    if ((expanded & 1023) === 0 && options.signal?.aborted) return { status: 'cancelled' }
    const station = state.pattern.stopStationIds[state.index]
    if (!state.fresh && station === toStationId) {
      const legs = legsFrom(state)
      return { status: 'found', transfers: state.cost[0], lengthM: state.cost[1], edgeCount: state.cost[2], legs, dataVersion: network.dataVersion }
    }
    const [transfers, length, count] = state.cost
    const edge = edges.get(`${state.pattern.id}\u0000${state.index}`)
    if (edge) offer(state.pattern, state.index + 1, false, [transfers, length + edge.lengthM, count + 1], { kind: 'ride', edge }, state)
    if (state.fresh) continue
    for (const item of continuations.get(`${state.pattern.id}\u0000${station}`) ?? []) {
      for (const stop of stops.get(station)!) if (stop.pattern.id === item.toPatternId) offer(stop.pattern, stop.index, true, state.cost, { kind: 'continuation', continuationId: item.id }, state)
    }
    for (const stop of stops.get(station)!) if (stop.pattern.id !== state.pattern.id) offer(stop.pattern, stop.index, true, [transfers + 1, length, count], { kind: 'transfer', fromStationId: station }, state)
    for (const walk of walks.get(station) ?? []) for (const stop of stops.get(walk.stationId) ?? []) {
      offer(stop.pattern, stop.index, true, [transfers + 1, length, count], { kind: 'transfer', fromStationId: station, transferId: walk.transferId }, state)
    }
  }
  if (options.signal?.aborted) return { status: 'cancelled' }
  return { status: 'disconnected' }
}
