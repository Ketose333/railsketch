import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import type { Baseline } from './baseline'

export type Evidence = { sourceName: string; sourceUrl: string; sourceDate: string | null }
export type RailService = { id: string; name: string; lineIds: string[] }
export type RailPattern = Evidence & { id: string; serviceId: string; stationIds: string[]; stopRefs: { stationId: string; nodeId: number; role: 'stop' | 'stop_position' | 'stop_entry_only' | 'stop_exit_only' }[] }
export type TrackTraversal = { trackSegmentId: string; direction: 'forward' | 'reverse'; fromIndex: number; toIndex: number; fromNodeId: number; toNodeId: number }
export type RideEdge = Evidence & { id: string; patternId: string; fromStationId: string; toStationId: string; geometry: { type: 'LineString'; coordinates: Coordinate[] }; trackPath: TrackTraversal[]; bidirectional: boolean }
export type TransferEdge = Evidence & { id: string; fromStationId: string; toStationId: string; bidirectional: boolean }
export type ContinuationEdge = Evidence & { fromPatternId: string; toPatternId: string; stationId: string }
export type RoutingNetwork = { schemaVersion: 1; dataVersion: string; completeness: 'draft' | 'reviewed'; services: RailService[]; patterns: RailPattern[]; rideEdges: RideEdge[]; transfers: TransferEdge[]; continuations: ContinuationEdge[]; coverage: { supportedStationIds: string[]; unsupportedStationIds: string[] } }
export type JourneyLeg = { kind: 'ride'; patternId: string; edgeIds: string[]; reversed: boolean[] } | { kind: 'transfer'; transferId: string }
export type GeneratedReference = { kind: 'minimum-transfer-reference'; dataVersion: string; startStationId: string; endStationId: string; transferCount: number; journeyId: string; legIndex: number; legs: JourneyLeg[] }
export type RailJourney = { startStationId: string; endStationId: string; transferCount: number; distanceMetres: number; legs: JourneyLeg[] }
export class RailRoutingError extends Error {}
export const RAIL_MESSAGES = { insufficient: '운행 연결 자료가 부족합니다.', disconnected: '두 역을 연결하는 운행 경로가 없습니다.', same: '출발역과 도착역을 다르게 선택해 주세요.', limit: '경로 탐색 상한을 넘었습니다. 구간을 나눠 주세요.', cancelled: '노선 자동 생성을 취소했습니다.' }
export const RAIL_LIMITS = { maxBytes: 8 * 1024 * 1024, maxEdges: 30_000, maxExpansions: 100_000, maxQueue: 200_000, yieldEvery: 500, timeoutMs: 15_000, maxRoutes: 50 } as const
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 128
const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(id)
const evidence = (v: Record<string, unknown>) => typeof v.sourceName === 'string' && v.sourceName.length > 0 && typeof v.sourceUrl === 'string' && /^https?:\/\//.test(v.sourceUrl) && (v.sourceDate === null || typeof v.sourceDate === 'string')
const coord = (v: unknown): v is Coordinate => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90
const fail = (message = RAIL_MESSAGES.insufficient): never => { throw new RailRoutingError(message) }

/** Validate references rather than inferring station equivalence or physical connectivity. */
export function parseRoutingNetwork(value: unknown, baseline: Baseline): RoutingNetwork {
  if (!object(value) || value.schemaVersion !== 1 || typeof value.dataVersion !== 'string' || !['draft', 'reviewed'].includes(value.completeness as string) || !Array.isArray(value.services) || !Array.isArray(value.patterns) || !Array.isArray(value.rideEdges) || !Array.isArray(value.transfers) || !Array.isArray(value.continuations) || !object(value.coverage) || !ids(value.coverage.supportedStationIds) || !ids(value.coverage.unsupportedStationIds)) fail()
  const data = value as unknown as RoutingNetwork
  if (data.rideEdges.length + data.transfers.length + data.continuations.length > RAIL_LIMITS.maxEdges || baseline.coverage?.asOf !== data.dataVersion) fail()
  const stations = new Map(baseline.stations.map(s => [s.id, s]))
  const lines = new Map(baseline.lines.map(l => [l.id, l]))
  const tracks = new Map(baseline.tracks.map(t => [t.id, t]))
  const unique = (rows: { id: string }[]) => { const set = new Set<string>(); for (const row of rows) { if (!object(row) || !id(row.id) || set.has(row.id)) fail(); set.add(row.id) } return set }
  const services = unique(data.services), patterns = unique(data.patterns)
  unique(data.rideEdges); unique(data.transfers)
  for (const s of data.services) if (!ids(s.lineIds) || !s.lineIds.length || typeof s.name !== 'string' || !s.lineIds.every(l => lines.get(l)?.status === 'operating')) fail()
  for (const p of data.patterns) if (!services.has(p.serviceId) || !evidence(p) || !ids(p.stationIds) || p.stationIds.length < 2 || new Set(p.stationIds).size !== p.stationIds.length || !p.stationIds.every(s => stations.get(s)?.coordinate) || !Array.isArray(p.stopRefs) || p.stopRefs.length !== p.stationIds.length || !p.stopRefs.every((r, i) => r.stationId === p.stationIds[i] && Number.isSafeInteger(r.nodeId) && r.nodeId > 0 && ['stop', 'stop_position', 'stop_entry_only', 'stop_exit_only'].includes(r.role))) fail()
  const patternMap = new Map(data.patterns.map(p => [p.id, p]))
  for (const e of data.rideEdges) {
    const p = patternMap.get(e.patternId)
    if (!p || !evidence(e) || !id(e.fromStationId) || !id(e.toStationId) || e.fromStationId === e.toStationId || !p.stationIds.some((s, i) => s === e.fromStationId && p.stationIds[i + 1] === e.toStationId) || typeof e.bidirectional !== 'boolean' || !object(e.geometry) || e.geometry.type !== 'LineString' || !Array.isArray(e.geometry.coordinates) || e.geometry.coordinates.length < 2 || e.geometry.coordinates.length > 20_000 || !e.geometry.coordinates.every(coord) || !Array.isArray(e.trackPath) || !e.trackPath.length) fail()
    let previous: Coordinate | null = null
    let previousNode: number | null = null
    const expected: Coordinate[] = []
    for (const t of e.trackPath) {
      const track = tracks.get(t.trackSegmentId) ?? fail()
      if (!track || !['forward', 'reverse'].includes(t.direction) || !Number.isInteger(t.fromIndex) || !Number.isInteger(t.toIndex) || t.fromIndex < 0 || t.toIndex < 0 || t.fromIndex >= track.geometry.coordinates.length || t.toIndex >= track.geometry.coordinates.length || t.fromIndex === t.toIndex || (t.direction === 'forward') !== (t.toIndex > t.fromIndex)) fail()
      const from = track.geometry.coordinates[t.fromIndex], to = track.geometry.coordinates[t.toIndex]
      if (!Number.isSafeInteger(t.fromNodeId) || !Number.isSafeInteger(t.toNodeId) || t.fromNodeId <= 0 || t.toNodeId <= 0 || previousNode !== null && previousNode !== t.fromNodeId) fail()
      previousNode = t.toNodeId
      if (previous && (previous[0] !== from[0] || previous[1] !== from[1])) fail()
      const path = t.direction === 'forward' ? track.geometry.coordinates.slice(t.fromIndex, t.toIndex + 1) : track.geometry.coordinates.slice(t.toIndex, t.fromIndex + 1).reverse()
      expected.push(...path.slice(expected.length ? 1 : 0))
      previous = to
    }
    if (!p) fail()
    const validPattern = p!
    const fromIndex = validPattern.stationIds.indexOf(e.fromStationId), toIndex = validPattern.stationIds.indexOf(e.toStationId)
    if (e.trackPath[0].fromNodeId !== validPattern.stopRefs[fromIndex]?.nodeId || e.trackPath.at(-1)!.toNodeId !== validPattern.stopRefs[toIndex]?.nodeId) fail()
    if (JSON.stringify(expected) !== JSON.stringify(e.geometry.coordinates)) fail()
  }
  for (const t of data.transfers) if (!evidence(t) || !stations.has(t.fromStationId) || !stations.has(t.toStationId) || typeof t.bidirectional !== 'boolean') fail()
  for (const c of data.continuations) if (!evidence(c) || !patterns.has(c.fromPatternId) || !patterns.has(c.toPatternId) || !patternMap.get(c.fromPatternId)!.stationIds.includes(c.stationId) || !patternMap.get(c.toPatternId)!.stationIds.includes(c.stationId)) fail()
  const supported = new Set(data.coverage.supportedStationIds), unsupported = new Set(data.coverage.unsupportedStationIds)
  if (supported.size !== data.coverage.supportedStationIds.length || unsupported.size !== data.coverage.unsupportedStationIds.length || [...supported].some(s => !stations.has(s) || unsupported.has(s)) || [...unsupported].some(s => !stations.has(s)) || stations.size !== supported.size + unsupported.size || data.patterns.some(p => p.stationIds.some(s => !supported.has(s)))) fail()
  return data
}

/** Stored references describe the generated historical proposal, not today's running authority. */
export function parseGeneratedReference(value: unknown): GeneratedReference {
  if (!object(value) || value.kind !== 'minimum-transfer-reference' || typeof value.dataVersion !== 'string' || value.dataVersion.length > 100 || !id(value.startStationId) || !id(value.endStationId) || !id(value.journeyId) || !Number.isInteger(value.transferCount) || (value.transferCount as number) < 0 || (value.transferCount as number) > 50 || !Number.isInteger(value.legIndex) || (value.legIndex as number) < 0 || !Array.isArray(value.legs) || !value.legs.length || value.legs.length > 100 || (value.legIndex as number) >= value.legs.length || JSON.stringify(value).length > 100_000) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  for (const leg of value.legs) {
    if (!object(leg)) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
    if (leg.kind === 'ride') { if (!id(leg.patternId) || !ids(leg.edgeIds) || !leg.edgeIds.length || leg.edgeIds.length > 500 || !Array.isArray(leg.reversed) || leg.reversed.length !== leg.edgeIds.length || !leg.reversed.every(v => typeof v === 'boolean')) throw Error('자동 생성 참고안 정보가 잘못되었습니다.') }
    else if (leg.kind !== 'transfer' || !id(leg.transferId)) throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  }
  if ((value.legs[value.legIndex as number] as Record<string, unknown>).kind !== 'ride') throw Error('자동 생성 참고안 정보가 잘못되었습니다.')
  return structuredClone(value) as unknown as GeneratedReference
}

export async function loadRoutingNetwork(baseline: Baseline, signal: AbortSignal): Promise<RoutingNetwork> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/routing-network.json`, { signal })
  if (!response.ok || !response.headers.get('content-type')?.includes('json')) fail()
  if (!response.body) fail()
  const reader = response.body!.getReader(), chunks: Uint8Array[] = []; let count = 0
  try { while (true) { const { value, done } = await reader.read(); if (done) break; count += value.byteLength; if (count > RAIL_LIMITS.maxBytes) fail(); chunks.push(value) } } finally { await reader.cancel() }
  const bytes = new Uint8Array(count); let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  try { return parseRoutingNetwork(JSON.parse(new TextDecoder().decode(bytes)), baseline) } catch (error) { if (error instanceof RailRoutingError) throw error; return fail() }
}
const distance = (coords: Coordinate[]) => coords.slice(1).reduce((sum, b, i) => { const a = coords[i]; return sum + Math.hypot((b[0] - a[0]) * Math.cos((a[1] + b[1]) * Math.PI / 360), b[1] - a[1]) * 111195 }, 0)
type Cost = [number, number, number]
const compare = (a: Cost, b: Cost) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
type Step = { to: string; cost: Cost; leg: JourneyLeg | null }
/** Pattern is the on-board state: a shared service name never grants a through ride. */
export async function minimumTransferJourney(network: RoutingNetwork, start: string, end: string, signal: AbortSignal, limits: { maxExpansions: number; maxQueue: number; yieldEvery: number } = RAIL_LIMITS): Promise<RailJourney> {
  if (network.patterns.some(p => new Set(p.stationIds).size !== p.stationIds.length)) fail()
  if (start === end) fail(RAIL_MESSAGES.same)
  if (![start, end].every(s => network.coverage.supportedStationIds.includes(s))) fail()
  const patternMap = new Map(network.patterns.map(p => [p.id, p]))
  const board = (station: string, pattern: string) => patternMap.get(pattern)!.stopRefs.some(r => r.stationId === station && r.role !== 'stop_exit_only')
  const alight = (station: string, pattern: string) => patternMap.get(pattern)!.stopRefs.some(r => r.stationId === station && r.role !== 'stop_entry_only')
  const key = (station: string, pattern: string) => JSON.stringify([station, pattern])
  const graph = new Map<string, Step[]>(), at = new Map<string, string[]>()
  const add = (from: string, step: Step) => graph.set(from, [...(graph.get(from) ?? []), step])
  for (const p of network.patterns) for (const s of p.stationIds) at.set(s, [...new Set([...(at.get(s) ?? []), p.id])])
  for (const e of network.rideEdges) {
    const cost: Cost = [0, distance(e.geometry.coordinates), 1]
    add(key(e.fromStationId, e.patternId), { to: key(e.toStationId, e.patternId), cost, leg: { kind: 'ride', patternId: e.patternId, edgeIds: [e.id], reversed: [false] } })
    if (e.bidirectional) add(key(e.toStationId, e.patternId), { to: key(e.fromStationId, e.patternId), cost, leg: { kind: 'ride', patternId: e.patternId, edgeIds: [e.id], reversed: [true] } })
  }
  for (const t of network.transfers) {
    const sides = t.bidirectional ? [[t.fromStationId, t.toStationId], [t.toStationId, t.fromStationId]] : [[t.fromStationId, t.toStationId]]
    for (const [from, to] of sides) for (const a of at.get(from) ?? []) for (const b of at.get(to) ?? []) if (alight(from, a) && board(to, b)) add(key(from, a), { to: key(to, b), cost: [1, 0, 1], leg: { kind: 'transfer', transferId: t.id } })
  }
  for (const c of network.continuations) add(key(c.stationId, c.fromPatternId), { to: key(c.stationId, c.toPatternId), cost: [0, 0, 1], leg: null })
  type Item = { state: string; cost: Cost }
  const heap: Item[] = []
  const less = (a: Item, b: Item) => compare(a.cost, b.cost) < 0 || compare(a.cost, b.cost) === 0 && a.state < b.state
  const push = (item: Item) => { heap.push(item); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p } if (heap.length > limits.maxQueue) fail(RAIL_MESSAGES.limit) }
  const pop = () => { const result = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; while (true) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && less(heap[c + 1], heap[c])) c++; if (!less(heap[c], heap[i])) break; [heap[c], heap[i]] = [heap[i], heap[c]]; i = c } } return result }
  const dist = new Map<string, Cost>(), prev = new Map<string, { from: string; leg: JourneyLeg | null }>()
  for (const p of at.get(start) ?? []) { if (!board(start, p)) continue; const state = key(start, p); dist.set(state, [0, 0, 0]); push({ state, cost: [0, 0, 0] }) }
  let expansions = 0
  while (heap.length) {
    if (signal.aborted) fail(RAIL_MESSAGES.cancelled)
    const current = pop(); if (compare(current.cost, dist.get(current.state)!) !== 0) continue
    if (++expansions > limits.maxExpansions) fail(RAIL_MESSAGES.limit)
    if (expansions % limits.yieldEvery === 0) await new Promise<void>(resolve => setTimeout(resolve, 0))
    if ((JSON.parse(current.state) as string[])[0] === end && alight(end, (JSON.parse(current.state) as string[])[1])) {
      const raw: JourneyLeg[] = []; let state = current.state
      while (prev.has(state)) { const step = prev.get(state)!; if (step.leg) raw.unshift(step.leg); state = step.from }
      const legs: JourneyLeg[] = []
      for (const leg of raw) { const last = legs.at(-1); if (leg.kind === 'ride' && last?.kind === 'ride' && leg.patternId === last.patternId) { last.edgeIds.push(...leg.edgeIds); last.reversed.push(...leg.reversed) } else legs.push(structuredClone(leg)) }
      return { startStationId: start, endStationId: end, transferCount: current.cost[0], distanceMetres: current.cost[1], legs }
    }
    for (const step of graph.get(current.state) ?? []) {
      const cost = current.cost.map((n, i) => n + step.cost[i]) as Cost
      if (!dist.has(step.to) || compare(cost, dist.get(step.to)!) < 0) { dist.set(step.to, cost); prev.set(step.to, { from: current.state, leg: step.leg }); push({ state: step.to, cost }) }
    }
  }
  return fail(RAIL_MESSAGES.disconnected)
}

/** Each ride leg is a separate editable route; walking transfers never become rail geometry. */
export function appendJourney(scenario: Scenario, journey: RailJourney, network: RoutingNetwork, baseline: Baseline): Scenario {
  const journeyId = crypto.randomUUID(), edges = new Map(network.rideEdges.map(e => [e.id, e])), patterns = new Map(network.patterns.map(p => [p.id, p])), stations = new Map(baseline.stations.map(s => [s.id, s]))
  const routes: ScenarioRoute[] = []
  journey.legs.forEach((leg, legIndex) => {
    if (leg.kind !== 'ride') return
    const coordinates: Coordinate[] = [], stopPositions: { id: string; index: number }[] = []
    leg.edgeIds.forEach((id, i) => {
      const e = edges.get(id) ?? fail()
      const reversed = leg.reversed[i], coords = reversed ? [...e.geometry.coordinates].reverse() : e.geometry.coordinates
      if (coordinates.length && (coordinates.at(-1)![0] !== coords[0][0] || coordinates.at(-1)![1] !== coords[0][1])) fail()
      if (!coordinates.length) stopPositions.push({ id: reversed ? e.toStationId : e.fromStationId, index: 0 })
      coordinates.push(...coords.slice(coordinates.length ? 1 : 0).map(p => [...p] as Coordinate))
      stopPositions.push({ id: reversed ? e.fromStationId : e.toStationId, index: coordinates.length - 1 })
    })
    if (coordinates.length > 2000 || stopPositions.length > 500) fail(RAIL_MESSAGES.limit)
    const pattern = patterns.get(leg.patternId)!, service = network.services.find(s => s.id === pattern.serviceId)!
    routes.push({ id: crypto.randomUUID(), name: `${service.name} 참고안`.slice(0, 100), geometry: { type: 'LineString', coordinates }, stations: stopPositions.map(s => ({ id: crypto.randomUUID(), name: stations.get(s.id)!.name, coordinate: [...coordinates[s.index]] as Coordinate, connectsToStationId: s.id, along: s.index === coordinates.length - 1 ? { segment: s.index - 1, t: 1 } : { segment: s.index, t: 0 } })), generatedFrom: { kind: 'minimum-transfer-reference', dataVersion: network.dataVersion, startStationId: journey.startStationId, endStationId: journey.endStationId, transferCount: journey.transferCount, journeyId, legIndex, legs: structuredClone(journey.legs) } })
  })
  if (!routes.length || scenario.routes.length + routes.length > RAIL_LIMITS.maxRoutes) fail(RAIL_MESSAGES.limit)
  const next = { ...scenario, routes: [...scenario.routes, ...routes], updatedAt: new Date().toISOString() }
  if (next.routes.reduce((sum, r) => sum + r.geometry.coordinates.length, 0) > 20_000 || JSON.stringify(next).length > 4 * 1024 * 1024) fail(RAIL_MESSAGES.limit)
  return next
}
