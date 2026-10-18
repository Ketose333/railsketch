import type { Coordinate, LineGeometry, Scenario, ScenarioRoute } from '../types'
import { ALONG_TOLERANCE_METRES, planarDistance } from './stationAlong'

export type Evidence = { sourceName: string; sourceUrl: string | null; baseYear: number; note: string }
export type RouteBasis = { geometry: LineGeometry; stations: { id: string; name: string; coordinate: Coordinate; interchangeId?: string }[] }
export type OperationProfile = { routeId: string; basis: RouteBasis; headwaySeconds: number; dwellSeconds: number; turnaroundStartSeconds: number; turnaroundEndSeconds: number; capacityPerTrain: number; serviceStartMinutes: number; serviceEndMinutes: number; segments: { fromStationId: string; toStationId: string; forwardSeconds: number; reverseSeconds: number }[]; evidence: Evidence }
export type StudyConditions = { serviceDate: string; periodStartMinutes: number; periodEndMinutes: number; accessMinutes: number; egressMinutes: number; transferWalkMinutes: number; evidence: Evidence }
export type Snapshot = { label: string; capturedAt: string; dataVersion: string; profiles: OperationProfile[]; routeNames: Record<string, string> }
export type OperationsStudy = { schemaVersion: 1; conditions: StudyConditions; profiles: OperationProfile[]; snapshots: Snapshot[] }
export type OperationEndpoint = { routeId: string; stationId: string }
export type RouteOperationResult = { routeId: string; routeName: string; forwardSeconds: number | null; reverseSeconds: number | null; cycleSeconds: number | null; requiredTrainsets: number | null; departuresPerDirection: number | null; capacityPerDirection: number | null; valid: boolean; issues: string[] }
export type JourneyResult = { totalMinutes: number; accessMinutes: number; egressMinutes: number; waitMinutes: number; inVehicleMinutes: number; transferMinutes: number; transfers: number; legs: { routeId: string; routeName: string; fromStationId: string; toStationId: string; seconds: number }[] }
export type AnalysisResult = { issues: string[]; routes: RouteOperationResult[]; journey: JourneyResult | null }

const MAX_PROFILES = 50, MAX_STATIONS = 500, MAX_ROUTE_GEOMETRY = 2000, MAX_GEOMETRY = 20000
const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key)
const fail = (message: string): never => { throw Error(message) }
function record(value: unknown, keys: readonly string[], message: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) return fail(message)
  const fields = Object.keys(value)
  if (fields.length > keys.length || fields.some(key => !keys.includes(key))) return fail(message)
  return value as Record<string, unknown>
}
function text(value: unknown, maximum: number, message: string, required = true): string {
  if (typeof value !== 'string' || value.length > maximum || required && !value.trim()) return fail(message)
  return value
}
function number(value: unknown, minimum: number, maximum: number, message: string, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum || integer && !Number.isInteger(value)) return fail(message)
  return value
}
function coordinate(value: unknown): Coordinate {
  if (!Array.isArray(value) || value.length !== 2) return fail('운행 기준 좌표가 올바르지 않습니다.')
  return [number(value[0], -180, 180, '운행 기준 경도가 올바르지 않습니다.'), number(value[1], -90, 90, '운행 기준 위도가 올바르지 않습니다.')]
}
const sameCoordinate = (a: Coordinate, b: Coordinate) => a[0] === b[0] && a[1] === b[1]
function parseEvidence(value: unknown): Evidence {
  const data = record(value, ['sourceName', 'sourceUrl', 'baseYear', 'note'], '운행 근거 형식이 올바르지 않습니다.')
  const sourceName = text(data.sourceName, 500, '운행 근거의 출처 이름을 입력해 주세요.')
  let sourceUrl: string | null = null
  if (data.sourceUrl !== null) {
    sourceUrl = text(data.sourceUrl, 2048, '운행 근거 URL이 올바르지 않습니다.')
    try { const url = new URL(sourceUrl); if (!/^https?:\/\//i.test(sourceUrl) || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error() }
    catch { return fail('운행 근거 URL은 인증정보 없는 HTTP 또는 HTTPS 주소여야 합니다.') }
  }
  return { sourceName, sourceUrl, baseYear: number(data.baseYear, 1900, 2200, '운행 근거 기준 연도가 올바르지 않습니다.', true), note: text(data.note, 2000, '운행 근거 메모가 너무 깁니다.', false) }
}
function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
function parseConditions(value: unknown): StudyConditions {
  const data = record(value, ['serviceDate', 'periodStartMinutes', 'periodEndMinutes', 'accessMinutes', 'egressMinutes', 'transferWalkMinutes', 'evidence'], '공통 운행 분석 조건이 올바르지 않습니다.')
  const serviceDate = text(data.serviceDate, 10, '분석 서비스 날짜가 올바르지 않습니다.')
  if (!validDate(serviceDate)) return fail('분석 서비스 날짜가 실제 달력 날짜가 아닙니다.')
  const periodStartMinutes = number(data.periodStartMinutes, 0, 2880, '분석 시작 시각은 정수 분이어야 합니다.', true)
  const periodEndMinutes = number(data.periodEndMinutes, 0, 2880, '분석 종료 시각은 정수 분이어야 합니다.', true)
  if (periodEndMinutes <= periodStartMinutes || periodEndMinutes - periodStartMinutes > 1440) return fail('분석 기간은 시작 이후부터 24시간 이내여야 합니다.')
  return { serviceDate, periodStartMinutes, periodEndMinutes,
    accessMinutes: number(data.accessMinutes, 0, 1440, '접근 시간은 0~1440분이어야 합니다.'), egressMinutes: number(data.egressMinutes, 0, 1440, '도착 후 이동 시간은 0~1440분이어야 합니다.'), transferWalkMinutes: number(data.transferWalkMinutes, 0, 1440, '환승 보행 시간은 0~1440분이어야 합니다.'), evidence: parseEvidence(data.evidence) }
}
function parseBasis(value: unknown): RouteBasis {
  const data = record(value, ['geometry', 'stations'], '운행 기준 선형과 정차역이 올바르지 않습니다.')
  const geometry = record(data.geometry, ['type', 'coordinates'], '운행 기준 선형이 올바르지 않습니다.')
  if (geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2 || geometry.coordinates.length > MAX_ROUTE_GEOMETRY) return fail('운행 기준 선형은 유효한 2~2000개 좌표가 필요합니다.')
  if (!Array.isArray(data.stations) || data.stations.length < 2 || data.stations.length > MAX_STATIONS) return fail('운행 패턴은 정차역이 2~500개여야 합니다.')
  const ids = new Set<string>()
  const stations = data.stations.map(value => {
    const station = record(value, ['id', 'name', 'coordinate', 'interchangeId'], '운행 기준 정차역 형식이 올바르지 않습니다.')
    const id = text(station.id, 128, '운행 기준 정차역 ID가 올바르지 않습니다.')
    if (ids.has(id)) return fail('운행 패턴에 중복된 정차역 ID가 있습니다.')
    ids.add(id)
    return { id, name: text(station.name, 100, '운행 기준 역명이 너무 깁니다.', false), coordinate: coordinate(station.coordinate), ...(station.interchangeId !== undefined && { interchangeId: text(station.interchangeId, 128, '운행 환승 ID가 올바르지 않습니다.') }) }
  })
  if (sameCoordinate(stations[0].coordinate, stations.at(-1)!.coordinate)) return fail('순환 패턴은 현재 양방향 운행 분석에서 지원하지 않습니다.')
  return { geometry: { type: 'LineString', coordinates: geometry.coordinates.map(coordinate) }, stations }
}
function parseProfile(value: unknown): OperationProfile {
  const data = record(value, ['routeId', 'basis', 'headwaySeconds', 'dwellSeconds', 'turnaroundStartSeconds', 'turnaroundEndSeconds', 'capacityPerTrain', 'serviceStartMinutes', 'serviceEndMinutes', 'segments', 'evidence'], '노선 운행 조건 형식이 올바르지 않습니다.')
  const routeId = text(data.routeId, 128, '노선 운행 ID가 올바르지 않습니다.'), basis = parseBasis(data.basis)
  const headwaySeconds = number(data.headwaySeconds, 1, 86400, '배차 간격은 1~86400초여야 합니다.')
  const serviceStartMinutes = number(data.serviceStartMinutes, 0, 2880, '운행 시작 시각은 정수 분이어야 합니다.', true), serviceEndMinutes = number(data.serviceEndMinutes, 0, 2880, '운행 종료 시각은 정수 분이어야 합니다.', true)
  if (serviceEndMinutes <= serviceStartMinutes) return fail('운행 종료 시각은 시작 이후여야 합니다.')
  if (!Array.isArray(data.segments) || data.segments.length !== basis.stations.length - 1) return fail('모든 인접 정차역 구간의 양방향 소요 시간을 입력해 주세요.')
  const segments = data.segments.map((value, index) => {
    const segment = record(value, ['fromStationId', 'toStationId', 'forwardSeconds', 'reverseSeconds'], '구간 운행 시간 형식이 올바르지 않습니다.')
    if (segment.fromStationId !== basis.stations[index].id || segment.toStationId !== basis.stations[index + 1].id) return fail('구간 운행 시간이 현재 정차역 순서와 일치하지 않습니다.')
    const forwardSeconds = number(segment.forwardSeconds, 0, 86400, '정방향 구간 시간은 0초 초과 86400초 이하여야 합니다.'), reverseSeconds = number(segment.reverseSeconds, 0, 86400, '역방향 구간 시간은 0초 초과 86400초 이하여야 합니다.')
    if (!forwardSeconds || !reverseSeconds) return fail('인접 정차역 구간 시간은 양방향 모두 0초보다 커야 합니다.')
    return { fromStationId: basis.stations[index].id, toStationId: basis.stations[index + 1].id, forwardSeconds, reverseSeconds }
  })
  return { routeId, basis, headwaySeconds, dwellSeconds: number(data.dwellSeconds, 0, 86400, '정차 시간이 올바르지 않습니다.'), turnaroundStartSeconds: number(data.turnaroundStartSeconds, 0, 86400, '시작역 회차 시간이 올바르지 않습니다.'), turnaroundEndSeconds: number(data.turnaroundEndSeconds, 0, 86400, '종점 회차 시간이 올바르지 않습니다.'), capacityPerTrain: number(data.capacityPerTrain, 1, 10000, '편성당 정원은 1~10000명 정수여야 합니다.', true), serviceStartMinutes, serviceEndMinutes, segments, evidence: parseEvidence(data.evidence) }
}
function parseProfiles(value: unknown): OperationProfile[] {
  if (!Array.isArray(value) || value.length > MAX_PROFILES) return fail('운행 조건은 50개 노선 이하만 저장할 수 있습니다.')
  const ids = new Set<string>(); let coordinates = 0
  return value.map(raw => {
    const item = parseProfile(raw)
    if (ids.has(item.routeId)) return fail('중복된 노선 운행 조건이 있습니다.')
    ids.add(item.routeId); coordinates += item.basis.geometry.coordinates.length
    if (coordinates > MAX_GEOMETRY) return fail('운행 조건 묶음의 선형 좌표 20000개 상한을 넘었습니다.')
    return item
  })
}
/** Frozen bases have no along/anchor fields; validate the explicit facility relation they do preserve. */
function validateSnapshotInterchanges(profiles: OperationProfile[]): void {
  const groups = new Map<string, { routeId: string; station: RouteBasis['stations'][number] }[]>()
  for (const profile of profiles) for (const station of profile.basis.stations) {
    if (!station.interchangeId) continue
    const members = groups.get(station.interchangeId) ?? []
    members.push({ routeId: profile.routeId, station }); groups.set(station.interchangeId, members)
  }
  for (const members of groups.values()) {
    if (members.length < 2) return fail('비교안 환승 연결에는 서로 다른 노선의 역이 두 개 이상 있어야 합니다.')
    if (new Set(members.map(member => member.routeId)).size !== members.length) return fail('비교안에서 같은 노선의 여러 역을 하나의 환승역으로 연결할 수 없습니다.')
    const reference = members[0].station
    if (members.some(({ station }) => station.name !== reference.name || planarDistance(station.coordinate, reference.coordinate) > ALONG_TOLERANCE_METRES)) return fail('비교안 환승역의 이름과 위치가 연결된 노선에서 일치하지 않습니다.')
  }
}
function parseSnapshot(value: unknown): Snapshot {
  const data = record(value, ['label', 'capturedAt', 'dataVersion', 'profiles', 'routeNames'], '저장한 운행 비교안 형식이 올바르지 않습니다.')
  const capturedAt = text(data.capturedAt, 40, '비교안 저장 시각이 올바르지 않습니다.')
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(capturedAt) || !validDate(capturedAt.slice(0, 10)) || !Number.isFinite(Date.parse(capturedAt))) return fail('비교안 저장 시각이 올바르지 않습니다.')
  const profiles = parseProfiles(data.profiles), names = record(data.routeNames, profiles.map(profile => profile.routeId), '비교안의 노선 이름이 운행 조건과 일치하지 않습니다.')
  validateSnapshotInterchanges(profiles)
  const routeNames = Object.fromEntries(profiles.map(profile => {
    if (!own(names, profile.routeId)) return fail('비교안의 노선 이름이 누락되었습니다.')
    return [profile.routeId, text(names[profile.routeId], 100, '비교안 노선 이름이 너무 깁니다.', false)]
  }))
  return { label: text(data.label, 100, '비교안 이름을 입력해 주세요.'), capturedAt, dataVersion: text(data.dataVersion, 100, '비교안의 자료 버전이 너무 깁니다.', false), profiles, routeNames }
}

/** Strict bounded clone; importing a study never repairs or recalculates its stored basis. */
export function parseOperationsStudy(value: unknown): OperationsStudy {
  const data = record(value, ['schemaVersion', 'conditions', 'profiles', 'snapshots'], '운행 분석 자료 형식이 올바르지 않습니다.')
  if (data.schemaVersion !== 1 || !Array.isArray(data.snapshots) || data.snapshots.length > 2) return fail('운행 분석 버전 또는 비교안 2개 상한이 올바르지 않습니다.')
  return { schemaVersion: 1, conditions: parseConditions(data.conditions), profiles: parseProfiles(data.profiles), snapshots: data.snapshots.map(parseSnapshot) }
}

/** The user's stored station order is the declared operating pattern; geometry is a revision fingerprint. */
export function routeBasis(route: ScenarioRoute): RouteBasis {
  return { geometry: { type: 'LineString', coordinates: route.geometry.coordinates.map(point => [...point] as Coordinate) }, stations: route.stations.map(station => ({ id: station.id, name: station.name, coordinate: [...station.coordinate] as Coordinate, ...(station.interchangeId !== undefined && { interchangeId: station.interchangeId }) })) }
}
export function profileIsStale(profile: OperationProfile, route: ScenarioRoute): boolean {
  const { basis } = profile
  return profile.routeId !== route.id || basis.geometry.type !== route.geometry.type || basis.geometry.coordinates.length !== route.geometry.coordinates.length || basis.geometry.coordinates.some((point, index) => !sameCoordinate(point, route.geometry.coordinates[index])) || basis.stations.length !== route.stations.length || basis.stations.some((station, index) => {
    const current = route.stations[index]
    return station.id !== current.id || !sameCoordinate(station.coordinate, current.coordinate) || station.interchangeId !== current.interchangeId
  })
}
const reason = (error: unknown) => error instanceof Error ? error.message : '운행 조건을 확인해 주세요.'
function invalid(route: Pick<ScenarioRoute, 'id' | 'name'>, issue: string): RouteOperationResult {
  return { routeId: route.id, routeName: route.name, forwardSeconds: null, reverseSeconds: null, cycleSeconds: null, requiredTrainsets: null, departuresPerDirection: null, capacityPerDirection: null, valid: false, issues: [issue] }
}
function routeResult(route: Pick<ScenarioRoute, 'id' | 'name'>, profile: OperationProfile, conditions: StudyConditions): RouteOperationResult {
  if (conditions.periodStartMinutes < profile.serviceStartMinutes || conditions.periodEndMinutes > profile.serviceEndMinutes) return invalid(route, '분석 기간 전체가 이 노선의 운행 시간 안에 있어야 합니다.')
  const dwell = (profile.basis.stations.length - 2) * profile.dwellSeconds
  const forwardSeconds = profile.segments.reduce((sum, segment) => sum + segment.forwardSeconds, dwell)
  const reverseSeconds = profile.segments.reduce((sum, segment) => sum + segment.reverseSeconds, dwell)
  const cycleSeconds = forwardSeconds + reverseSeconds + profile.turnaroundStartSeconds + profile.turnaroundEndSeconds
  const requiredTrainsets = Math.ceil(cycleSeconds / profile.headwaySeconds)
  const first = Math.max(0, Math.ceil((conditions.periodStartMinutes - profile.serviceStartMinutes) * 60 / profile.headwaySeconds))
  const end = Math.ceil((conditions.periodEndMinutes - profile.serviceStartMinutes) * 60 / profile.headwaySeconds)
  const departuresPerDirection = Math.max(0, end - first), capacityPerDirection = departuresPerDirection * profile.capacityPerTrain
  if (![forwardSeconds, reverseSeconds, cycleSeconds, requiredTrainsets, departuresPerDirection, capacityPerDirection].every(Number.isFinite) || ![first, end, requiredTrainsets, departuresPerDirection, capacityPerDirection].every(Number.isSafeInteger)) return invalid(route, '배차 간격과 공급량이 정확하게 계산할 수 있는 수치 범위를 벗어났습니다.')
  return { routeId: route.id, routeName: route.name, forwardSeconds, reverseSeconds, cycleSeconds, requiredTrainsets, departuresPerDirection, capacityPerDirection, valid: true, issues: [] }
}

export function snapshotOperations(scenario: Scenario, study: OperationsStudy, label: string): Snapshot {
  const conditions = parseConditions(study.conditions)
  if (!Array.isArray(study.profiles) || study.profiles.length > MAX_PROFILES || scenario.routes.length > MAX_PROFILES) return fail('저장할 노선 운행 조건의 상한을 넘었습니다.')
  const profiles: OperationProfile[] = [], names: [string, string][] = []
  for (const route of scenario.routes) {
    if (route.stations.length < 2) continue
    const matching = study.profiles.filter(profile => profile.routeId === route.id)
    if (matching.length !== 1) return fail(`${route.name}: 모든 노선의 운행 조건을 먼저 입력해 주세요.`)
    const profile = parseProfile(matching[0])
    if (profileIsStale(profile, route)) return fail(`${route.name}: 노선 또는 정차역 변경 후 운행 조건을 다시 적용해 주세요.`)
    const result = routeResult(route, profile, conditions)
    if (!result.valid) return fail(`${route.name}: ${result.issues.join(' ')}`)
    profiles.push({ ...profile, basis: routeBasis(route) }); names.push([route.id, route.name])
  }
  return parseSnapshot({ label, capturedAt: new Date().toISOString(), dataVersion: scenario.dataVersion, profiles, routeNames: Object.fromEntries(names) })
}

type Event = { kind: 'wait' | 'walk' | 'dwell' | 'ride'; routeId?: string; routeName?: string; fromStationId?: string; toStationId?: string }
type Edge = { to: number; seconds: number; event?: Event }
type Stop = { profile: OperationProfile; routeName: string; stationId: string; node: number }
/** Four states per stop retain direction and separate through dwell from new boarding. */
function shortestJourney(profiles: OperationProfile[], names: Map<string, string>, conditions: StudyConditions, origin: OperationEndpoint, destination: OperationEndpoint): JourneyResult | null {
  const graph: Edge[][] = [], stops = new Map<string, Stop>(), groups = new Map<string, Map<string, Stop[]>>()
  const key = (routeId: string, stationId: string) => JSON.stringify([routeId, stationId])
  let edgeCount = 0
  const node = () => { if (graph.length >= 150002) return fail('운행 경로 상태 수 상한을 넘었습니다.'); graph.push([]); return graph.length - 1 }
  const edge = (from: number, to: number, seconds: number, event?: Event) => {
    if (++edgeCount > 450000 || !Number.isFinite(seconds) || seconds < 0) return fail('운행 경로 계산량 또는 시간 상한을 넘었습니다.')
    graph[from].push({ to, seconds, ...(event && { event }) })
  }
  for (const profile of profiles) {
    const routeName = names.get(profile.routeId) ?? profile.routeId
    const routeStops = profile.basis.stations.map(station => {
      const first = node(); node(); node(); node()
      const stop = { profile, routeName, stationId: station.id, node: first }
      stops.set(key(profile.routeId, station.id), stop)
      if (station.interchangeId) {
        let group = groups.get(station.interchangeId)
        if (!group) { group = new Map(); groups.set(station.interchangeId, group) }
        const members = group.get(profile.routeId) ?? []; members.push(stop); group.set(profile.routeId, members)
      }
      return stop
    })
    routeStops.forEach((stop, index) => {
      const n = stop.node, wait = profile.headwaySeconds / 2
      if (index + 1 < routeStops.length) {
        edge(n, n + 1, profile.dwellSeconds, { kind: 'dwell' })
        edge(n + 2, n + 1, wait, { kind: 'wait' })
        edge(n + 1, routeStops[index + 1].node, profile.segments[index].forwardSeconds, { kind: 'ride', routeId: profile.routeId, routeName, fromStationId: stop.stationId, toStationId: routeStops[index + 1].stationId })
      }
      if (index > 0) {
        edge(n + 2, n + 3, profile.dwellSeconds, { kind: 'dwell' })
        edge(n, n + 3, wait, { kind: 'wait' })
        edge(n + 3, routeStops[index - 1].node + 2, profile.segments[index - 1].reverseSeconds, { kind: 'ride', routeId: profile.routeId, routeName, fromStationId: stop.stationId, toStationId: routeStops[index - 1].stationId })
      }
    })
  }
  const start = stops.get(key(origin.routeId, origin.stationId)), finish = stops.get(key(destination.routeId, destination.stationId))
  if (!start || !finish) return null
  const source = node(), target = node(), walk = conditions.transferWalkMinutes * 60
  edge(source, start.node + 1, start.profile.headwaySeconds / 2, { kind: 'wait' })
  edge(source, start.node + 3, start.profile.headwaySeconds / 2, { kind: 'wait' })
  edge(finish.node, target, 0); edge(finish.node + 2, target, 0)
  // Prefix/suffix hubs reach every other route in O(stops + route groups), excluding the incoming route.
  for (const group of groups.values()) {
    if (group.size < 2) continue
    const members = [...group.values()], prefix = members.map(node), suffix = members.map(node)
    const startIndex = members.findIndex(routeStops => routeStops.includes(start)), finishIndex = members.findIndex(routeStops => routeStops.includes(finish))
    // An endpoint can walk to/from another platform without an artificial train ride or origin dwell.
    if (startIndex > 0) edge(source, prefix[startIndex - 1], walk, { kind: 'walk' })
    if (startIndex >= 0 && startIndex + 1 < members.length) edge(source, suffix[startIndex + 1], walk, { kind: 'walk' })
    if (startIndex >= 0 && finishIndex >= 0 && startIndex !== finishIndex) edge(source, target, walk, { kind: 'walk' })
    members.forEach((routeStops, index) => {
      if (index > 0) edge(prefix[index], prefix[index - 1], 0)
      if (index + 1 < members.length) edge(suffix[index], suffix[index + 1], 0)
      for (const stop of routeStops) {
        for (const hub of [prefix[index], suffix[index]]) for (const departure of [stop.node + 1, stop.node + 3]) edge(hub, departure, stop.profile.headwaySeconds / 2, { kind: 'wait' })
        for (const arrival of [stop.node, stop.node + 2]) {
          if (finishIndex >= 0 && index !== finishIndex) edge(arrival, target, walk, { kind: 'walk' })
          if (index > 0) edge(arrival, prefix[index - 1], conditions.transferWalkMinutes * 60, { kind: 'walk' })
          if (index + 1 < members.length) edge(arrival, suffix[index + 1], conditions.transferWalkMinutes * 60, { kind: 'walk' })
        }
      }
    })
  }
  const distances = new Float64Array(graph.length).fill(Infinity), previous = new Int32Array(graph.length).fill(-1), taken: (Edge | undefined)[] = new Array(graph.length)
  const heap: { node: number; cost: number }[] = []
  let pushes = 0
  const push = (entry: { node: number; cost: number }) => {
    if (++pushes > 2000000) return fail('운행 최단 경로 탐색 상한을 넘었습니다.')
    heap.push(entry); let index = heap.length - 1
    while (index) { const parent = (index - 1) >>> 1; if (heap[parent].cost <= entry.cost) break; heap[index] = heap[parent]; index = parent }
    heap[index] = entry
  }
  const pop = () => {
    const first = heap[0], last = heap.pop()!
    if (heap.length) {
      let index = 0
      while (index * 2 + 1 < heap.length) { let child = index * 2 + 1; if (child + 1 < heap.length && heap[child + 1].cost < heap[child].cost) child++; if (heap[child].cost >= last.cost) break; heap[index] = heap[child]; index = child }
      heap[index] = last
    }
    return first
  }
  distances[source] = 0; push({ node: source, cost: 0 })
  while (heap.length) {
    const current = pop()
    if (current.cost !== distances[current.node]) continue
    if (current.node === target) break
    for (const next of graph[current.node]) {
      const cost = current.cost + next.seconds
      if (cost >= distances[next.to]) continue
      distances[next.to] = cost; previous[next.to] = current.node; taken[next.to] = next; push({ node: next.to, cost })
    }
  }
  if (!Number.isFinite(distances[target])) return null
  const path: Edge[] = []
  for (let cursor = target; cursor !== source; cursor = previous[cursor]) { if (previous[cursor] < 0 || path.length > graph.length) return fail('운행 경로 복원 상한을 넘었습니다.'); path.push(taken[cursor]!) }
  path.reverse()
  let waitSeconds = 0, inVehicleSeconds = 0, walkSeconds = 0, transfers = 0
  const legs: JourneyResult['legs'] = []
  let newBoarding = true
  for (const item of path) {
    const event = item.event
    if (event?.kind === 'wait') { waitSeconds += item.seconds; newBoarding = true }
    else if (event?.kind === 'walk') { walkSeconds += item.seconds; transfers++ }
    else if (event?.kind === 'dwell') { inVehicleSeconds += item.seconds; if (legs.length) legs.at(-1)!.seconds += item.seconds }
    else if (event?.kind === 'ride') {
      inVehicleSeconds += item.seconds
      if (!newBoarding && legs.at(-1)?.routeId === event.routeId) { legs.at(-1)!.toStationId = event.toStationId!; legs.at(-1)!.seconds += item.seconds }
      else legs.push({ routeId: event.routeId!, routeName: event.routeName!, fromStationId: event.fromStationId!, toStationId: event.toStationId!, seconds: item.seconds })
      newBoarding = false
    }
  }
  return { totalMinutes: conditions.accessMinutes + conditions.egressMinutes + (waitSeconds + inVehicleSeconds + walkSeconds) / 60, accessMinutes: conditions.accessMinutes, egressMinutes: conditions.egressMinutes, waitMinutes: waitSeconds / 60, inVehicleMinutes: inVehicleSeconds / 60, transferMinutes: walkSeconds / 60, transfers, legs }
}

export function analyzeOperations(routes: ScenarioRoute[], study: OperationsStudy, origin: OperationEndpoint | null, destination: OperationEndpoint | null): AnalysisResult {
  const issues: string[] = [], results: RouteOperationResult[] = [], profiles: OperationProfile[] = []
  const current = routes.filter(route => route.stations.length >= 2)
  let conditions: StudyConditions
  try {
    conditions = parseConditions(study?.conditions)
    if (routes.length > MAX_PROFILES || !Array.isArray(study.profiles) || study.profiles.length > MAX_PROFILES) throw Error('운행 분석 노선 50개 상한을 넘었습니다.')
    const coordinateCount = study.profiles.filter(profile => current.some(route => route.id === profile?.routeId)).reduce((sum, profile) => sum + (profile?.basis?.geometry?.coordinates?.length ?? 0), 0)
    if (coordinateCount > MAX_GEOMETRY) throw Error('운행 조건 묶음의 선형 좌표 20000개 상한을 넘었습니다.')
  } catch (error) { const issue = reason(error); return { issues: [issue], routes: current.map(route => invalid(route, issue)), journey: null } }
  for (const route of current) {
    try {
      const matching = study.profiles.filter(profile => profile?.routeId === route.id)
      if (matching.length !== 1) throw Error('현재 노선의 운행 조건이 없거나 중복되었습니다.')
      const profile = parseProfile(matching[0])
      if (profileIsStale(profile, route)) throw Error('노선 또는 정차역 변경 후 운행 조건을 다시 적용해 주세요.')
      const result = routeResult(route, profile, conditions)
      results.push(result)
      if (result.valid) profiles.push(profile)
      else issues.push(`${route.name}: ${result.issues.join(' ')}`)
    } catch (error) { const issue = reason(error); results.push(invalid(route, issue)); issues.push(`${route.name}: ${issue}`) }
  }
  if (!current.length) issues.push('정차역이 2개 이상인 노선의 운행 조건을 먼저 입력해 주세요.')
  if (!origin || !destination || issues.length) return { issues, routes: results, journey: null }
  if (origin.routeId === destination.routeId && origin.stationId === destination.stationId) return { issues: ['출발역과 도착역을 다르게 선택해 주세요.'], routes: results, journey: null }
  try {
    const journey = shortestJourney(profiles, new Map(routes.map(route => [route.id, route.name])), conditions, origin, destination)
    if (!journey) issues.push('선택한 출발·도착역 사이에 유효한 운행·명시 환승 경로가 없습니다.')
    return { issues, routes: results, journey }
  } catch (error) { return { issues: [...issues, reason(error)], routes: results, journey: null } }
}
export function analyzeSnapshot(snapshot: Snapshot, conditions: StudyConditions, origin: OperationEndpoint | null, destination: OperationEndpoint | null): AnalysisResult {
  try {
    const frozen = parseSnapshot(snapshot)
    const routes: ScenarioRoute[] = frozen.profiles.map(profile => ({ id: profile.routeId, name: frozen.routeNames[profile.routeId], ...profile.basis }))
    return analyzeOperations(routes, { schemaVersion: 1, conditions, profiles: frozen.profiles, snapshots: [] }, origin, destination)
  } catch (error) { return { issues: [reason(error)], routes: [], journey: null } }
}
