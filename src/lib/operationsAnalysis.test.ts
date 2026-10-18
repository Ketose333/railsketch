import { describe, expect, it } from 'vitest'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import { analyzeOperations, analyzeSnapshot, parseOperationsStudy, profileIsStale, routeBasis, snapshotOperations, type Evidence, type OperationProfile, type OperationsStudy, type StudyConditions } from './operationsAnalysis'

const evidence = (): Evidence => ({ sourceName: '운행계획 검토안', sourceUrl: 'https://example.org/operations', baseYear: 2026, note: '직접 입력한 가정' })
const conditions = (): StudyConditions => ({ serviceDate: '2026-10-18', periodStartMinutes: 361, periodEndMinutes: 375, accessMinutes: 5, egressMinutes: 3, transferWalkMinutes: 4, evidence: evidence() })
function route(id = 'r1', count = 3): ScenarioRoute {
  const coordinates: Coordinate[] = Array.from({ length: count }, (_, index) => [127 + index * .001, 37])
  return { id, name: `${id} 노선`, geometry: { type: 'LineString', coordinates: [coordinates[0], coordinates.at(-1)!] }, stations: coordinates.map((coordinate, index) => ({ id: `${id}-s${index}`, name: `정차역 ${index}`, coordinate, along: { segment: 0, t: index / (count - 1) } })) }
}
function profile(input: ScenarioRoute = route()): OperationProfile {
  return {
    routeId: input.id,
    basis: { geometry: structuredClone(input.geometry), stations: input.stations.map(({ id, name, coordinate, interchangeId }) => ({ id, name, coordinate: [...coordinate] as Coordinate, ...(interchangeId && { interchangeId }) })) },
    headwaySeconds: 420, dwellSeconds: 30, turnaroundStartSeconds: 60, turnaroundEndSeconds: 90, capacityPerTrain: 1000,
    serviceStartMinutes: 360, serviceEndMinutes: 1440,
    segments: input.stations.slice(1).map((station, index) => ({ fromStationId: input.stations[index].id, toStationId: station.id, forwardSeconds: index === 0 ? 120 : 180, reverseSeconds: index === 0 ? 150 : 210 })),
    evidence: evidence(),
  }
}
const study = (routes = [route()]): OperationsStudy => ({ schemaVersion: 1, conditions: conditions(), profiles: routes.map(profile), snapshots: [] })
const endpoint = (routeId: string, index: number) => ({ routeId, stationId: `${routeId}-s${index}` })
const scenario = (routes = [route()]): Scenario => ({ schemaVersion: 1, id: 'scenario', name: '운행 검토', updatedAt: '2026-10-18T00:00:00.000Z', dataVersion: 'fixture-2026', routes })
function transferNetwork() {
  const a = route('a'), b = route('b')
  a.stations[1].interchangeId = 'explicit-hub'
  b.stations[0].coordinate = [...a.stations[1].coordinate]
  b.stations[0].interchangeId = 'explicit-hub'
  b.geometry.coordinates[0] = [...b.stations[0].coordinate]
  const input = study([a, b])
  input.profiles[1].headwaySeconds = 600
  input.profiles[1].segments[0].forwardSeconds = 90
  return { routes: [a, b], input }
}
function endpointTransferNetwork() {
  const routes = [route('a', 2), route('b', 2)]
  routes.forEach(inputRoute => { inputRoute.stations[0].interchangeId = 'endpoint-hub' })
  const input = study(routes)
  input.conditions.accessMinutes = 0; input.conditions.egressMinutes = 0
  input.profiles.forEach(item => { item.headwaySeconds = 600; item.dwellSeconds = 0; item.turnaroundStartSeconds = 0; item.turnaroundEndSeconds = 0; item.segments.forEach(segment => { segment.forwardSeconds = 120; segment.reverseSeconds = 120 }) })
  return { routes, input }
}
const numericFields = ['forwardSeconds', 'reverseSeconds', 'cycleSeconds', 'requiredTrainsets', 'departuresPerDirection', 'capacityPerDirection'] as const

describe('directional operations with explicit, supplied travel times', () => {
  it('hand-calculates intermediate dwell, terminal turnarounds, minimum fleet and offered capacity', () => {
    const routes = [route()], input = study(routes), before = JSON.stringify({ routes, input })
    const result = analyzeOperations(routes, input, endpoint('r1', 0), endpoint('r1', 2))
    expect(result.issues).toEqual([])
    expect(result.routes).toHaveLength(1)
    expect(result.routes[0]).toMatchObject({ routeId: 'r1', routeName: 'r1 노선', forwardSeconds: 330, reverseSeconds: 390, cycleSeconds: 870, requiredTrainsets: 3, departuresPerDirection: 2, capacityPerDirection: 2000, valid: true, issues: [] })
    expect(result.journey).toMatchObject({ totalMinutes: 17, accessMinutes: 5, egressMinutes: 3, waitMinutes: 3.5, inVehicleMinutes: 5.5, transferMinutes: 0, transfers: 0, legs: [{ routeId: 'r1', routeName: 'r1 노선', fromStationId: 'r1-s0', toStationId: 'r1-s2', seconds: 330 }] })
    expect(JSON.stringify({ routes, input })).toBe(before)
  })
  it.each([[0, 1, 2], [1, 2, 3], [2, 1, 3.5], [2, 0, 6.5]])('uses direction-specific sections and no origin/destination dwell for %i→%i', (from, to, minutes) => {
    const result = analyzeOperations([route()], study(), endpoint('r1', from), endpoint('r1', to))
    expect(result.journey?.inVehicleMinutes).toBe(minutes)
    expect(result.journey?.totalMinutes).toBe(5 + 3 + 3.5 + minutes)
  })
  it.each([[360, 367, 1], [361, 367, 0], [367, 374, 1], [361, 375, 2]])('counts phase-aligned departures in the half-open interval [%i,%i)', (start, end, expected) => {
    const input = study(); input.conditions.periodStartMinutes = start; input.conditions.periodEndMinutes = end
    const result = analyzeOperations([route()], input, null, null)
    expect(result.routes[0]).toMatchObject({ valid: true, departuresPerDirection: expected, capacityPerDirection: expected * 1000 })
  })
  it('supports a next-day analysis interval using service-day minutes without changing the service date', () => {
    const input = study(); input.conditions.periodStartMinutes = 1500; input.conditions.periodEndMinutes = 1514
    input.profiles[0].serviceStartMinutes = 1440; input.profiles[0].serviceEndMinutes = 1620
    expect(analyzeOperations([route()], input, null, null).routes[0]).toMatchObject({ valid: true, departuresPerDirection: 2 })
    expect(input.conditions.serviceDate).toBe('2026-10-18')
  })
  it('uses the supplied station sequence as a declared operating pattern even without along or baseline connections', () => {
    const inputRoute = route(); inputRoute.stations.forEach(station => { delete station.along; station.connectsToStationId = 'baseline-only' })
    expect(analyzeOperations([inputRoute], study([inputRoute]), endpoint('r1', 0), endpoint('r1', 2)).journey?.inVehicleMinutes).toBe(5.5)
  })
  it('returns no fabricated numeric result for missing, malformed, stale or out-of-window profiles', () => {
    const mutations = [
      (input: OperationsStudy) => { input.profiles = [] },
      (input: OperationsStudy) => { input.profiles[0].headwaySeconds = 0 },
      (input: OperationsStudy) => { input.profiles[0].basis.geometry.coordinates[0][0] += .01 },
      (input: OperationsStudy) => { input.profiles[0].segments[0].toStationId = 'wrong-order' },
      (input: OperationsStudy) => { input.profiles[0].serviceStartMinutes = 362 },
      (input: OperationsStudy) => { input.profiles[0].serviceEndMinutes = 374 },
    ]
    for (const mutate of mutations) {
      const input = study(); mutate(input)
      const result = analyzeOperations([route()], input, endpoint('r1', 0), endpoint('r1', 2))
      expect(result.journey).toBeNull()
      expect(result.issues.length).toBeGreaterThan(0)
      expect(result.routes[0]).toMatchObject({ routeId: 'r1', valid: false })
      for (const field of numericFields) expect(result.routes[0][field], field).toBeNull()
    }
  })
  it('withholds the journey when another required route is incomplete, even if the selected OD has a valid route', () => {
    const routes = [route(), route('missing')], input = study([routes[0]])
    const result = analyzeOperations(routes, input, endpoint('r1', 0), endpoint('r1', 2))
    expect(result.routes[0].valid).toBe(true)
    expect(result.routes[1].valid).toBe(false)
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.journey).toBeNull()
  })
  it.each([Number.MIN_VALUE, 1e-20])('does not emit Infinity or unsafe integers for an extremely short headway %s', headwaySeconds => {
    const input = study(); input.profiles[0].headwaySeconds = headwaySeconds
    const result = analyzeOperations([route()], input, endpoint('r1', 0), endpoint('r1', 2))
    expect(result.routes[0].valid).toBe(false)
    for (const field of numericFields) expect(result.routes[0][field], field).toBeNull()
    expect(result.journey).toBeNull()
  })
  it('marks a closed station pattern unsupported even when the terminal IDs differ', () => {
    const inputRoute = route(); inputRoute.stations[2].coordinate = [...inputRoute.stations[0].coordinate]
    const result = analyzeOperations([inputRoute], study([inputRoute]), endpoint('r1', 0), endpoint('r1', 2))
    expect(result.routes[0].valid).toBe(false)
    expect(result.routes[0].issues.length).toBeGreaterThan(0)
    expect(result.journey).toBeNull()
  })
  it('returns journey:null for unselected, unknown or identical OD endpoints', () => {
    for (const [from, to] of [[null, null], [endpoint('r1', 0), null], [endpoint('missing', 0), endpoint('r1', 2)], [endpoint('r1', 0), endpoint('r1', 0)]]) {
      expect(analyzeOperations([route()], study(), from, to).journey).toBeNull()
    }
  })
})

describe('explicit transfers and minimum expected journey time', () => {
  it.each([
    [endpoint('a', 0), endpoint('b', 1), 'b'],
    [endpoint('a', 1), endpoint('b', 0), 'a'],
  ] as const)('allows the OD endpoint to access another explicitly linked platform without riding an unnecessary loop', (from, to, riddenRoute) => {
    const { routes, input } = endpointTransferNetwork()
    const result = analyzeOperations(routes, input, from, to)
    expect(result.issues).toEqual([])
    expect(result.journey).toMatchObject({ totalMinutes: 11, waitMinutes: 5, inVehicleMinutes: 2, transferMinutes: 4 })
    expect(result.journey?.legs.map(leg => leg.routeId)).toEqual([riddenRoute])
  })
  it.each([4, 0])('connects two distinct endpoint platforms in the same explicit hub by %i minutes of walking only', transferWalkMinutes => {
    const { routes, input } = endpointTransferNetwork(); input.conditions.transferWalkMinutes = transferWalkMinutes
    const result = analyzeOperations(routes, input, endpoint('a', 0), endpoint('b', 0))
    expect(result.issues).toEqual([])
    expect(result.journey).toMatchObject({ totalMinutes: transferWalkMinutes, waitMinutes: 0, inVehicleMinutes: 0, transferMinutes: transferWalkMinutes, legs: [] })
  })
  it('adds walking and half a headway for every new boarding, excluding alighting dwell', () => {
    const { routes, input } = transferNetwork()
    const result = analyzeOperations(routes, input, endpoint('a', 0), endpoint('b', 1))
    expect(result.journey).toMatchObject({ totalMinutes: 24, waitMinutes: 8.5, inVehicleMinutes: 3.5, transferMinutes: 4, transfers: 1, legs: [
      { routeId: 'a', fromStationId: 'a-s0', toStationId: 'a-s1', seconds: 120 },
      { routeId: 'b', fromStationId: 'b-s0', toStationId: 'b-s1', seconds: 90 },
    ] })
  })
  it('never creates a transfer from equal names, coordinates, a physical crossing or the same baseline station ID', () => {
    const { routes } = transferNetwork()
    for (const inputRoute of routes) inputRoute.stations.forEach(station => { delete station.interchangeId; station.name = '같은 이름'; station.connectsToStationId = 'same-baseline-facility' })
    expect(analyzeOperations(routes, study(routes), endpoint('a', 0), endpoint('b', 1)).journey).toBeNull()
  })
  it('keeps waiting and walking assumptions in the choice of a faster route rather than minimizing transfers alone', () => {
    const { routes, input } = transferNetwork()
    const direct = route('direct', 2)
    direct.stations[0].coordinate = [...routes[0].stations[0].coordinate]
    direct.stations[1].coordinate = [...routes[1].stations[1].coordinate]
    direct.stations[0].interchangeId = 'origin-hub'; routes[0].stations[0].interchangeId = 'origin-hub'
    direct.stations[1].interchangeId = 'destination-hub'; routes[1].stations[1].interchangeId = 'destination-hub'
    const all = [...routes, direct], allStudy = study(all)
    allStudy.profiles[1] = { ...input.profiles[1], basis: profile(routes[1]).basis }
    allStudy.profiles[2].headwaySeconds = 60; allStudy.profiles[2].segments[0].forwardSeconds = 3600
    const result = analyzeOperations(all, allStudy, endpoint('a', 0), endpoint('b', 1))
    expect(result.journey?.legs.map(leg => leg.routeId)).toEqual(['a', 'b'])
    expect(result.journey?.totalMinutes).toBe(24)
  })
  it('never teleports between two stations of one line that share an interchange ID', () => {
    const inputRoute = route(); inputRoute.stations[0].interchangeId = 'repeated'; inputRoute.stations[2].interchangeId = 'repeated'
    const result = analyzeOperations([inputRoute], study([inputRoute]), endpoint('r1', 0), endpoint('r1', 2))
    expect(result.journey).toMatchObject({ inVehicleMinutes: 5.5, transfers: 0, waitMinutes: 3.5 })
  })
  it('remains bounded for fifty 500-stop routes with one explicitly shared hub', () => {
    const routes = Array.from({ length: 50 }, (_, index) => route(`long-${index}`, 500))
    routes.forEach(inputRoute => { inputRoute.stations[250].interchangeId = 'large-hub' })
    const input = study(routes)
    input.profiles.forEach(item => { item.headwaySeconds = 600; item.dwellSeconds = 10; item.segments.forEach(segment => { segment.forwardSeconds = 60; segment.reverseSeconds = 60 }) })
    const result = analyzeOperations(routes, input, endpoint('long-0', 0), endpoint('long-49', 499))
    expect(result.routes).toHaveLength(50)
    expect(result.routes.every(item => item.valid)).toBe(true)
    expect(result.journey?.transfers).toBe(1)
    expect(result.journey?.inVehicleMinutes).toBeCloseTo((250 * 60 + 249 * 10 + 249 * 60 + 248 * 10) / 60, 8)
  }, 10000)
})

describe('basis and frozen comparison snapshots', () => {
  it('deep-clones only operating-basis fields and ignores display-name changes for staleness', () => {
    const inputRoute = route(), item = profile(inputRoute), basis = routeBasis(inputRoute)
    expect(basis).toEqual(item.basis)
    expect(basis).not.toBe(inputRoute)
    const renamed = structuredClone(inputRoute); renamed.name = '새 노선 이름'; renamed.stations[0].name = '새 역 이름'; renamed.stations[0].connectsToStationId = 'another-baseline'
    expect(profileIsStale(item, renamed)).toBe(false)
    basis.geometry.coordinates[0][0] = 128; basis.stations[0].coordinate[0] = 128
    expect(inputRoute.geometry.coordinates[0][0]).toBe(127)
    expect(inputRoute.stations[0].coordinate[0]).toBe(127)
  })
  it('invalidates changed route identity, geometry, station identity/order/coordinates and explicit transfers', () => {
    const item = profile()
    const mutations = [
      (inputRoute: ScenarioRoute) => { inputRoute.id = 'different-route' },
      (inputRoute: ScenarioRoute) => { inputRoute.geometry.coordinates[1][0] += .001 },
      (inputRoute: ScenarioRoute) => { inputRoute.stations[0].id = 'different-stop' },
      (inputRoute: ScenarioRoute) => { inputRoute.stations.reverse() },
      (inputRoute: ScenarioRoute) => { inputRoute.stations[1].coordinate[1] += .001 },
      (inputRoute: ScenarioRoute) => { inputRoute.stations[1].interchangeId = 'new-transfer' },
      (inputRoute: ScenarioRoute) => { inputRoute.stations.pop() },
    ]
    for (const mutate of mutations) { const inputRoute = route(); mutate(inputRoute); expect(profileIsStale(item, inputRoute)).toBe(true) }
  })
  it('freezes names, data version and profiles, excludes removed routes and ignores empty routes', () => {
    const inputScenario = scenario(), inputStudy = study()
    inputStudy.profiles.push(profile(route('deleted')))
    inputScenario.routes.push({ id: 'empty', name: '빈 노선', geometry: { type: 'LineString', coordinates: [] }, stations: [] })
    const frozen = snapshotOperations(inputScenario, inputStudy, '기준안')
    expect(frozen).toMatchObject({ label: '기준안', dataVersion: 'fixture-2026', routeNames: { r1: 'r1 노선' } })
    expect(Number.isNaN(Date.parse(frozen.capturedAt))).toBe(false)
    expect(frozen.profiles.map(item => item.routeId)).toEqual(['r1'])
    inputStudy.profiles[0].segments[0].forwardSeconds = 900; inputScenario.routes[0].name = '수정 후 이름'
    expect(frozen.profiles[0].segments[0].forwardSeconds).toBe(120)
    const result = analyzeSnapshot(frozen, conditions(), endpoint('r1', 0), endpoint('r1', 2))
    expect(result.routes[0]).toMatchObject({ routeName: 'r1 노선', forwardSeconds: 330 })
    expect(result.journey?.totalMinutes).toBe(17)
  })
  it('requires complete, current input for every nonempty route before saving a snapshot', () => {
    const inputScenario = scenario([route(), route('new-route')])
    expect(() => snapshotOperations(inputScenario, study(), '기준안')).toThrow()
    const inputStudy = study(inputScenario.routes); inputScenario.routes[0].geometry.coordinates[0][0] += .001
    expect(() => snapshotOperations(inputScenario, inputStudy, '대안 A')).toThrow()
    const invalid = study(); invalid.profiles[0].headwaySeconds = 0
    expect(() => snapshotOperations(scenario(), invalid, '대안 A')).toThrow()
  })
  it('freezes the current display names after a name-only change without making operating times stale', () => {
    const inputScenario = scenario(), inputStudy = study()
    inputScenario.routes[0].name = '현재 노선명'; inputScenario.routes[0].stations[1].name = '현재 역명'
    expect(profileIsStale(inputStudy.profiles[0], inputScenario.routes[0])).toBe(false)
    const frozen = snapshotOperations(inputScenario, inputStudy, '기준안')
    expect(frozen.routeNames.r1).toBe('현재 노선명')
    expect(frozen.profiles[0].basis.stations[1].name).toBe('현재 역명')
    expect(inputStudy.profiles[0].basis.stations[1].name).toBe('정차역 1')
  })
  it('compares snapshots and the current plan under the same supplied analysis conditions', () => {
    const input = study(), frozen = snapshotOperations(scenario(), input, '기준안')
    input.conditions.accessMinutes = 9
    const comparisonConditions = conditions(); comparisonConditions.accessMinutes = 1
    const original = JSON.stringify({ frozen, comparisonConditions })
    const previous = analyzeSnapshot(frozen, comparisonConditions, endpoint('r1', 0), endpoint('r1', 2))
    const current = analyzeOperations([route()], { ...input, conditions: comparisonConditions }, endpoint('r1', 0), endpoint('r1', 2))
    expect(previous.journey?.totalMinutes).toBe(13)
    expect(current.journey).toEqual(previous.journey)
    expect(JSON.stringify({ frozen, comparisonConditions })).toBe(original)
  })
})

describe('strict, bounded operating-study JSON parsing', () => {
  it.each(['far-coordinate', 'different-name', 'singleton', 'same-route'] as const)('rejects a frozen snapshot with an invalid explicit interchange relation: %s', mode => {
    const { routes, input } = endpointTransferNetwork()
    if (mode === 'same-route') { routes[0] = route('a', 3); routes[0].stations[0].interchangeId = 'endpoint-hub'; input.profiles[0] = profile(routes[0]) }
    const frozen = snapshotOperations(scenario(routes), input, '기준안')
    const first = frozen.profiles[0].basis.stations[0], peer = frozen.profiles[1].basis.stations[0]
    if (mode === 'far-coordinate') peer.coordinate = [130, 37]
    else if (mode === 'different-name') peer.name = '다른 시설'
    else if (mode === 'singleton') delete peer.interchangeId
    else Object.assign(frozen.profiles[0].basis.stations[1], { interchangeId: first.interchangeId, name: first.name, coordinate: [...first.coordinate] })
    expect(() => parseOperationsStudy({ ...input, snapshots: [frozen] })).toThrow()
    const result = analyzeSnapshot(frozen, input.conditions, endpoint('a', 0), endpoint('b', 1))
    expect(result.issues.length).toBeGreaterThan(0)
    expect(result.journey).toBeNull()
  })
  it('preserves stale current-profile interchange fingerprints while validating frozen snapshots separately', () => {
    const { input } = endpointTransferNetwork()
    input.profiles[1].basis.stations[0].coordinate = [130, 37]
    expect(parseOperationsStudy(input).profiles[1].basis.stations[0].coordinate).toEqual([130, 37])
  })
  it('accepts a frozen explicit interchange within the existing one-metre coordinate tolerance', () => {
    const { routes, input } = endpointTransferNetwork(), frozen = snapshotOperations(scenario(routes), input, '기준안')
    frozen.profiles[1].basis.stations[0].coordinate[0] += .000001
    expect(parseOperationsStudy({ ...input, snapshots: [frozen] }).snapshots[0].profiles).toHaveLength(2)
  })
  it('round-trips the complete schema with two frozen snapshots and no shared references', () => {
    const input = study(); input.snapshots = [snapshotOperations(scenario(), input, '기준안'), snapshotOperations(scenario(), input, '대안 A')]
    const clone = parseOperationsStudy(JSON.parse(JSON.stringify(input)))
    expect(clone).toEqual(input)
    clone.profiles[0].basis.stations[0].coordinate[0] = 128
    clone.snapshots[0].profiles[0].segments[0].forwardSeconds = 800
    expect(input.profiles[0].basis.stations[0].coordinate[0]).toBe(127)
    expect(input.snapshots[0].profiles[0].segments[0].forwardSeconds).toBe(120)
  })
  it.each(['2024-02-29', '2000-02-29', '2026-12-31'])('accepts a valid calendar service date %s', date => {
    const input = study(); input.conditions.serviceDate = date
    expect(parseOperationsStudy(input).conditions.serviceDate).toBe(date)
  })
  it.each(['2026-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-10-18T00:00:00Z', '18/10/2026'])('rejects invalid or ambiguous service date %s', date => {
    const input = study(); input.conditions.serviceDate = date
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it.each([
    ['headwaySeconds', 0], ['headwaySeconds', -1], ['headwaySeconds', Infinity], ['headwaySeconds', NaN], ['headwaySeconds', 86401],
    ['headwaySeconds', Number.MIN_VALUE], ['headwaySeconds', 1e-20], ['headwaySeconds', .5],
    ['dwellSeconds', -1], ['dwellSeconds', 86401], ['turnaroundStartSeconds', -1], ['turnaroundEndSeconds', 86401],
    ['capacityPerTrain', 0], ['capacityPerTrain', 1.5], ['capacityPerTrain', 10001],
    ['serviceStartMinutes', -1], ['serviceEndMinutes', 2881], ['serviceEndMinutes', 360],
  ])('rejects invalid profile %s=%s', (field, value) => {
    const input = study(); Object.assign(input.profiles[0], { [field]: value })
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it.each([
    ['periodStartMinutes', -1], ['periodEndMinutes', 2881], ['periodEndMinutes', 361], ['periodEndMinutes', 1802],
    ['accessMinutes', -1], ['egressMinutes', NaN], ['transferWalkMinutes', Infinity],
  ])('rejects invalid common condition %s=%s', (field, value) => {
    const input = study(); Object.assign(input.conditions, { [field]: value })
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it.each([
    ['conditions', 'periodStartMinutes'], ['conditions', 'periodEndMinutes'],
    ['profile', 'serviceStartMinutes'], ['profile', 'serviceEndMinutes'],
  ])('rejects fractional %s.%s so HH:MM values round-trip without changing the service clock', (scope, field) => {
    const input = study(), target = scope === 'conditions' ? input.conditions : input.profiles[0]
    Object.assign(target, { [field]: (target as unknown as Record<string, number>)[field] + .5 })
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it('accepts the one-second headway boundary with finite safe supply and fleet values', () => {
    const input = study(); input.profiles[0].headwaySeconds = 1
    expect(parseOperationsStudy(input).profiles[0].headwaySeconds).toBe(1)
    const result = analyzeOperations([route()], input, null, null)
    expect(result.routes[0]).toMatchObject({ valid: true, requiredTrainsets: 870, departuresPerDirection: 840, capacityPerDirection: 840000 })
  })
  it.each(['javascript:alert(1)', 'data:text/plain,evidence', 'file:///private/evidence', '//example.org/source'])('rejects unsafe evidence URL %s', sourceUrl => {
    const input = study(); input.profiles[0].evidence.sourceUrl = sourceUrl
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it('accepts null URLs while requiring a named source and a supported integer base year', () => {
    const input = study(); input.conditions.evidence.sourceUrl = null
    expect(parseOperationsStudy(input).conditions.evidence.sourceUrl).toBeNull()
    for (const baseYear of [1899, 2201, 2026.5, NaN]) { const copy = study(); copy.profiles[0].evidence.baseYear = baseYear; expect(() => parseOperationsStudy(copy)).toThrow() }
    input.profiles[0].evidence.sourceName = ''
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it('preserves source names of up to 500 characters and rejects longer evidence names', () => {
    const input = study(); input.profiles[0].evidence.sourceName = '출'.repeat(500)
    expect(parseOperationsStudy(input).profiles[0].evidence.sourceName).toBe(input.profiles[0].evidence.sourceName)
    input.profiles[0].evidence.sourceName += '처'
    expect(() => parseOperationsStudy(input)).toThrow()
  })
  it('rejects unknown/prototype fields instead of copying unbounded hidden payloads', () => {
    const extra = { ...study(), unexpected: 'unrecognized' }
    expect(() => parseOperationsStudy(extra)).toThrow()
    const hostile = JSON.parse(JSON.stringify(study()).replace('"schemaVersion":1', '"schemaVersion":1,"__proto__":{"polluted":true}'))
    expect(() => parseOperationsStudy(hostile)).toThrow()
    expect(Object.prototype).not.toHaveProperty('polluted')
  })
  it('requires complete ordered adjacent sections, unique profiles and unique station IDs', () => {
    const mutations = [
      (input: OperationsStudy) => { input.profiles[0].segments.pop() },
      (input: OperationsStudy) => { input.profiles[0].segments.reverse() },
      (input: OperationsStudy) => { input.profiles[0].segments[0].fromStationId = 'missing' },
      (input: OperationsStudy) => { input.profiles[0].segments[0].forwardSeconds = 0 },
      (input: OperationsStudy) => { input.profiles[0].segments[0].reverseSeconds = Infinity },
      (input: OperationsStudy) => { input.profiles[0].basis.stations[1].id = input.profiles[0].basis.stations[0].id },
      (input: OperationsStudy) => { input.profiles.push(structuredClone(input.profiles[0])) },
      (input: OperationsStudy) => { input.profiles[0].basis.stations[0].coordinate = [181, 37] },
      (input: OperationsStudy) => { input.profiles[0].basis.geometry.coordinates[0][1] = 91 },
      (input: OperationsStudy) => { input.profiles[0].basis.stations.pop(); input.profiles[0].basis.stations.pop() },
    ]
    for (const mutate of mutations) { const input = study(); mutate(input); expect(() => parseOperationsStudy(input)).toThrow() }
  })
  it('enforces the route, station, snapshot and geometry budgets before allocating a routing graph', () => {
    const tooManyProfiles = study(Array.from({ length: 51 }, (_, index) => route(`r${index}`)))
    expect(() => parseOperationsStudy(tooManyProfiles)).toThrow()
    const tooManyStations = study([route('large', 501)])
    expect(() => parseOperationsStudy(tooManyStations)).toThrow()
    const tooManySnapshots = study(); tooManySnapshots.snapshots = Array.from({ length: 3 }, () => snapshotOperations(scenario(), study(), '기준안'))
    expect(() => parseOperationsStudy(tooManySnapshots)).toThrow()
    const tooMuchGeometry = study(); tooMuchGeometry.profiles[0].basis.geometry.coordinates = Array.from({ length: 20001 }, (_, index): Coordinate => [127 + index / 100000, 37])
    expect(() => parseOperationsStudy(tooMuchGeometry)).toThrow()
  })
  it('matches the existing 2000-point per-route limit while retaining the 20000-point group limit', () => {
    const perRoute = study(); perRoute.profiles[0].basis.geometry.coordinates = Array.from({ length: 2001 }, (_, index): Coordinate => [127 + index / 100000, 37])
    expect(() => parseOperationsStudy(perRoute)).toThrow()
    const group = study(Array.from({ length: 11 }, (_, index) => route(`geometry-${index}`)))
    group.profiles.forEach(item => { item.basis.geometry.coordinates = Array.from({ length: 2000 }, (_, index): Coordinate => [127 + index / 100000, 37]) })
    expect(() => parseOperationsStudy(group)).toThrow()
  })
  it('requires frozen route names and valid capture times for every snapshot profile', () => {
    const input = study(); input.snapshots = [snapshotOperations(scenario(), input, '기준안')]
    delete input.snapshots[0].routeNames.r1
    expect(() => parseOperationsStudy(input)).toThrow()
    const second = study(); second.snapshots = [snapshotOperations(scenario(), second, '기준안')]; second.snapshots[0].capturedAt = 'not-a-date'
    expect(() => parseOperationsStudy(second)).toThrow()
  })
})
