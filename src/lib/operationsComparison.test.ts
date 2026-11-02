import { describe, expect, it } from 'vitest'
import type { Scenario } from '../types'
import { parseOperationsStudy, routeBasis, snapshotOperations, type JourneyResult, type OperationsStudy } from './operationsAnalysis'
import { compareOperationJourneys, describeOperationChanges, explainJourneyChange } from './operationsComparison'
import { parseScenario } from './scenario'

function fixture() {
  const scenario: Scenario = { schemaVersion: 1, id: 'comparison-test', name: '합성 비교', updatedAt: '2026-11-02T00:00:00.000Z', dataVersion: 'fixture', routes: [{ id: 'r', name: '가상선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.02, 37]] }, stations: [{ id: 'a', name: '시점', coordinate: [127, 37] }, { id: 'b', name: '중간', coordinate: [127.01, 37] }, { id: 'c', name: '종점', coordinate: [127.02, 37] }] }] }
  const evidence = { sourceName: '직접 만든 합성 입력', sourceUrl: null, baseYear: 2026, note: '실제 수요 아님' }
  const study: OperationsStudy = { schemaVersion: 1, conditions: { serviceDate: '2026-11-02', periodStartMinutes: 420, periodEndMinutes: 480, accessMinutes: 2, egressMinutes: 3, transferWalkMinutes: 2, evidence }, profiles: [{ routeId: 'r', basis: routeBasis(scenario.routes[0]), headwaySeconds: 360, dwellSeconds: 60, turnaroundStartSeconds: 60, turnaroundEndSeconds: 60, capacityPerTrain: 1000, serviceStartMinutes: 360, serviceEndMinutes: 1320, segments: [{ fromStationId: 'a', toStationId: 'b', forwardSeconds: 600, reverseSeconds: 720 }, { fromStationId: 'b', toStationId: 'c', forwardSeconds: 600, reverseSeconds: 720 }], evidence }], snapshots: [], journeys: [{ id: 'forward', label: '시점에서 종점', origin: { routeId: 'r', stationId: 'a' }, destination: { routeId: 'r', stationId: 'c' } }, { id: 'reverse', label: '종점에서 시점', origin: { routeId: 'r', stationId: 'c' }, destination: { routeId: 'r', stationId: 'a' } }] }
  study.snapshots.push(snapshotOperations(scenario, study, '기준안'))
  return { scenario, study }
}

function journey(overrides: Partial<JourneyResult> = {}): JourneyResult {
  return { totalMinutes: 29, accessMinutes: 0, egressMinutes: 0, waitMinutes: 3, inVehicleMinutes: 26, transferMinutes: 0, transfers: 0, legs: [], ...overrides }
}

describe('saved operation journeys', () => {
  it('preserves absent legacy journeys and strictly clones optional journeys through scenario JSON', () => {
    const { scenario, study } = fixture()
    const old = structuredClone(study); delete old.journeys
    expect(Object.hasOwn(parseOperationsStudy(old), 'journeys')).toBe(false)
    const parsed = parseScenario(JSON.parse(JSON.stringify({ ...scenario, operationalStudy: study })))
    expect(parsed.operationalStudy?.journeys).toEqual(study.journeys)
    parsed.operationalStudy!.journeys![0].origin.stationId = 'changed'
    expect(study.journeys![0].origin.stationId).toBe('a')
  })
  it('accepts removed station references so frozen alternatives remain inspectable', () => {
    const { study } = fixture(); study.journeys![0].origin.stationId = 'removed'
    expect(parseOperationsStudy(study).journeys![0].origin.stationId).toBe('removed')
  })
  it.each([
    (study: OperationsStudy) => { study.journeys = Array.from({ length: 21 }, (_, index) => ({ ...study.journeys![0], id: String(index) })) },
    (study: OperationsStudy) => { study.journeys![1].id = study.journeys![0].id },
    (study: OperationsStudy) => { study.journeys![0].label = ' ' },
    (study: OperationsStudy) => { study.journeys![0].id = '' },
    (study: OperationsStudy) => { study.journeys![0].id = 'x'.repeat(129) },
    (study: OperationsStudy) => { study.journeys![0].label = 'x'.repeat(101) },
    (study: OperationsStudy) => { study.journeys![0].origin.stationId = '' },
    (study: OperationsStudy) => { study.journeys![0].destination.routeId = 'x'.repeat(129) },
    (study: OperationsStudy) => { Object.assign(study.journeys![0], { unknown: true }) },
    (study: OperationsStudy) => { Object.assign(study.journeys![0].origin, { unknown: true }) },
    (study: OperationsStudy) => { study.journeys![0].destination = structuredClone(study.journeys![0].origin) },
    (study: OperationsStudy) => { Object.assign(study, { journeys: null }) },
    (study: OperationsStudy) => { Object.assign(study.journeys![0], { origin: [] }) },
  ])('rejects malformed or unbounded journey inputs', mutate => {
    const { study } = fixture(); mutate(study)
    expect(() => parseOperationsStudy(study)).toThrow()
  })
  it('accepts the maximum twenty questions with independent identities', () => {
    const { study } = fixture()
    study.journeys = Array.from({ length: 20 }, (_, index) => ({ ...study.journeys![0], id: String(index) }))
    expect(parseOperationsStudy(study).journeys).toHaveLength(20)
    study.journeys = []
    expect(parseOperationsStudy(study).journeys).toEqual([])
  })
})

describe('input changes from the named baseline', () => {
  it('describes frequency and numeric operating inputs without asserting a cause', () => {
    const { scenario, study } = fixture()
    Object.assign(study.profiles[0], { headwaySeconds: 720, dwellSeconds: 30, turnaroundStartSeconds: 120, turnaroundEndSeconds: 180, capacityPerTrain: 800, serviceStartMinutes: 390, serviceEndMinutes: 1500 })
    study.profiles[0].segments[0].forwardSeconds = 500
    study.profiles[0].evidence.note = '배차 검토'
    const before = JSON.stringify({ scenario, study })
    const changes = describeOperationChanges(scenario, study)
    expect(changes).toContain('가상선 일반 배차 6분 → 12분')
    expect(changes).toContain('가상선 일반 정차시간 60초 → 30초')
    expect(changes).toContain('가상선 일반 시점 회차 60초 → 120초')
    expect(changes).toContain('가상선 일반 종점 회차 60초 → 180초')
    expect(changes).toContain('가상선 일반 편성 정원 1,000명 → 800명')
    expect(changes).toContain('가상선 일반 운행 시간 06:00~22:00 → 06:30~25:00')
    expect(changes).toContain('가상선 일반 역간 주행시간 변경 (1개 구간)')
    expect(changes).toContain('가상선 일반 운행 근거 변경')
    expect(JSON.stringify({ scenario, study })).toBe(before)
  })
  it('describes created and removed services by their explicit identities', () => {
    const { scenario, study } = fixture()
    const express = { ...structuredClone(study.profiles[0]), serviceId: 'express', serviceName: '급행', serviceKind: 'express' as const, stopStationIds: ['a', 'c'], headwaySeconds: 720 }
    study.profiles.push(express)
    expect(describeOperationChanges(scenario, study)).toEqual(['가상선 급행 계통 추가 (배차 12분, 2개 역 정차)'])
    study.snapshots[0].profiles.push(structuredClone(express))
    study.profiles = [express]
    expect(describeOperationChanges(scenario, study)).toEqual(['가상선 일반 계통 삭제'])
  })
  it('shows station names for a changed express pattern instead of only station counts', () => {
    const { scenario, study } = fixture()
    Object.assign(study.profiles[0], { serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: ['a', 'b', 'c'] })
    study.snapshots[0] = snapshotOperations(scenario, study, '기준안')
    study.profiles[0].stopStationIds = ['a', 'c']
    expect(describeOperationChanges(scenario, study)).toEqual(['가상선 급행 정차역 통과로 변경: 중간'])
  })
  it('returns no descriptions for absent, mismatched or stale baseline/current assumptions', () => {
    const { scenario, study } = fixture(); study.profiles[0].headwaySeconds = 720
    study.snapshots[0].label = '대안 A'
    expect(describeOperationChanges(scenario, study)).toEqual([])
    study.snapshots[0].label = '기준안'; study.snapshots[0].dataVersion = 'old'
    expect(describeOperationChanges(scenario, study)).toEqual([])
    study.snapshots[0].dataVersion = scenario.dataVersion
    scenario.routes[0].stations[0].coordinate[0] += .01
    expect(describeOperationChanges(scenario, study)).toEqual([])
  })
  it('returns an empty array for unchanged input rather than a fabricated modification', () => {
    const { scenario, study } = fixture()
    expect(describeOperationChanges(scenario, study)).toEqual([])
  })
  it('suppresses invalid assumptions, missing current routes and ambiguous baselines', () => {
    const { scenario, study } = fixture(); study.profiles[0].headwaySeconds = -1
    expect(describeOperationChanges(scenario, study)).toEqual([])
    study.profiles[0].headwaySeconds = 720; scenario.routes = []
    expect(describeOperationChanges(scenario, study)).toEqual([])
    const second = fixture(); second.study.snapshots.push(structuredClone(second.study.snapshots[0]))
    expect(describeOperationChanges(second.scenario, second.study)).toEqual([])
  })
  it('bounds long station lists while preserving recognizable names and the omitted count', () => {
    const { scenario, study } = fixture()
    const route = scenario.routes[0]
    route.stations = Array.from({ length: 8 }, (_, index) => ({ id: String(index), name: `정차역${index}${'가'.repeat(70)}`, coordinate: [127 + index * .004, 37] }))
    const profile = study.profiles[0]
    profile.basis = routeBasis(route)
    profile.segments = route.stations.slice(1).map((station, index) => ({ fromStationId: route.stations[index].id, toStationId: station.id, forwardSeconds: 600, reverseSeconds: 600 }))
    Object.assign(profile, { serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: route.stations.map(station => station.id) })
    study.snapshots[0] = snapshotOperations(scenario, study, '기준안')
    profile.stopStationIds = ['0', '7']
    const result = describeOperationChanges(scenario, study)[0]
    expect(result).toContain('정차역1')
    expect(result).toContain('외 2개 역')
    expect(result.length).toBeLessThan(400)
  })
  it('names added and skipped stations even when the first four stops do not change', () => {
    const { scenario, study } = fixture()
    const route = scenario.routes[0]
    route.stations = Array.from({ length: 8 }, (_, index) => ({ id: String(index), name: `정차역${index}`, coordinate: [127 + index * .004, 37] }))
    const profile = study.profiles[0]
    profile.basis = routeBasis(route)
    profile.segments = route.stations.slice(1).map((station, index) => ({ fromStationId: route.stations[index].id, toStationId: station.id, forwardSeconds: 600, reverseSeconds: 600 }))
    Object.assign(profile, { serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: ['0', '1', '2', '3', '4', '7'] })
    study.snapshots[0] = snapshotOperations(scenario, study, '기준안')
    profile.stopStationIds = ['0', '1', '2', '3', '5', '7']
    expect(describeOperationChanges(scenario, study)).toEqual(['가상선 급행 정차역 추가: 정차역5; 통과로 변경: 정차역4'])
  })
})

describe('operation journey change explanations', () => {
  it('explains six minutes saved in-vehicle and three extra waiting minutes as a net three minutes saved', () => {
    const result = explainJourneyChange(journey(), journey({ totalMinutes: 26, waitMinutes: 6, inVehicleMinutes: 20 }))
    expect(result.status).toBe('faster'); expect(result.deltaMinutes).toBe(-3)
    expect(result.components.find(item => item.key === 'waitMinutes')?.deltaMinutes).toBe(3)
    expect(result.components.find(item => item.key === 'inVehicleMinutes')?.deltaMinutes).toBe(-6)
    expect(result.explanation).toContain('3분 단축')
    expect(result.explanation).toContain('차내 6분 감소')
    expect(result.explanation).toContain('대기 3분 증가')
    expect(result.components.reduce((sum, item) => sum + item.deltaMinutes, 0)).toBe(result.deltaMinutes)
  })
  it('distinguishes increased time, equal time with changed components, and unavailable input', () => {
    expect(explainJourneyChange(journey(), journey({ totalMinutes: 32, waitMinutes: 6 })).status).toBe('slower')
    const same = explainJourneyChange(journey(), journey({ waitMinutes: 6, inVehicleMinutes: 23 }))
    expect(same).toMatchObject({ status: 'same', deltaMinutes: 0 })
    expect(same.explanation).toContain('대기 3분 증가')
    expect(explainJourneyChange(null, journey())).toMatchObject({ status: 'unavailable', deltaMinutes: null, components: [] })
    expect(explainJourneyChange(journey(), null).status).toBe('unavailable')
  })
  it('uses a small tolerance for arithmetic equality without inventing change', () => {
    const base = journey({ totalMinutes: .1 + .2, waitMinutes: .1, inVehicleMinutes: .2 })
    const current = journey({ totalMinutes: .3, waitMinutes: .1, inVehicleMinutes: .2 })
    expect(explainJourneyChange(base, current)).toMatchObject({ status: 'same', deltaMinutes: 0 })
  })
  it.each([-1, 1])('does not round a nonzero %i change into a zero-minute claim', sign => {
    const change = sign * .00001
    const result = explainJourneyChange(journey(), journey({ totalMinutes: 29 + change, inVehicleMinutes: 26 + change }))
    expect(result.status).toBe(sign < 0 ? 'faster' : 'slower')
    expect(result.explanation).toContain(`총 0.001분 미만 ${sign < 0 ? '단축' : '증가'}`)
    expect(result.explanation).toContain(`차내 0.001분 미만 ${sign < 0 ? '감소' : '증가'}`)
    expect(result.explanation).not.toContain('총 0분')
  })
  it('includes access, egress and transfer changes without attributing them to an invented cause', () => {
    const result = explainJourneyChange(journey(), journey({ totalMinutes: 35, accessMinutes: 1, egressMinutes: 2, transferMinutes: 3 }))
    expect(result.components.map(component => component.deltaMinutes)).toEqual([1, 0, 0, 3, 2])
    expect(result.deltaMinutes).toBe(6)
    expect(result.explanation).toContain('접근 1분 증가')
    expect(result.explanation).toContain('환승 보행 3분 증가')
    expect(result.explanation).toContain('이탈 2분 증가')
    expect(explainJourneyChange(journey(), journey()).explanation).toBe('총 통행 시간 변화 없음.')
  })
})

describe('several journeys compared under shared conditions', () => {
  it('compares both directions against the named baseline without mutating inputs', () => {
    const { scenario, study } = fixture()
    study.profiles[0].headwaySeconds = 720
    const before = JSON.stringify({ scenario, study })
    const rows = compareOperationJourneys(scenario, study)
    expect(rows).toHaveLength(2)
    expect(rows[0].comparisons.map(item => item.label)).toEqual(['기준안', '현재안 B'])
    expect(rows[0].comparisons[0].result.journey?.totalMinutes).toBe(29)
    expect(rows[0].comparisons[1].result.journey?.totalMinutes).toBe(32)
    expect(rows[1].comparisons[0].result.journey?.totalMinutes).toBe(33)
    expect(rows[1].comparisons[1].result.journey?.totalMinutes).toBe(36)
    expect(rows.every(row => row.comparisons[1].change.status === 'slower')).toBe(true)
    expect(JSON.stringify({ scenario, study })).toBe(before)
  })
  it('reports unavailable when the current station was removed, retaining frozen numbers', () => {
    const { scenario, study } = fixture(); scenario.routes[0].stations.pop()
    const cols = compareOperationJourneys(scenario, study)[0].comparisons
    expect(cols[0].result.journey?.totalMinutes).toBe(29)
    expect(cols[1].result.journey).toBeNull()
    expect(cols[1].change.status).toBe('unavailable')
    expect(cols[1].change.deltaMinutes).toBeNull()
  })
  it('does not turn missing endpoints or out-of-version results into zero', () => {
    const { scenario, study } = fixture()
    study.snapshots[0].dataVersion = 'other'
    const cols = compareOperationJourneys(scenario, study)[0].comparisons
    expect(cols[0].result.journey).toBeNull()
    expect(cols[0].result.issues.join()).toContain('버전')
    expect(cols[1].result.journey).not.toBeNull()
    expect(cols[1].change.status).toBe('unavailable')
    study.snapshots[0].dataVersion = scenario.dataVersion
    study.journeys![0].origin.stationId = 'missing'
    expect(compareOperationJourneys(scenario, study)[0].comparisons.every(item => item.result.journey === null)).toBe(true)
  })
  it('does not use the first alternative as an implicit baseline', () => {
    const { scenario, study } = fixture(); study.snapshots[0].label = '대안 A'
    expect(compareOperationJourneys(scenario, study)[0].comparisons.every(item => item.change.status === 'unavailable')).toBe(true)
    delete study.journeys
    expect(compareOperationJourneys(scenario, study)).toEqual([])
  })
  it('keeps alternative A between the named baseline and current results', () => {
    const { scenario, study } = fixture()
    study.snapshots.unshift({ ...structuredClone(study.snapshots[0]), label: '대안 A' })
    expect(compareOperationJourneys(scenario, study)[0].comparisons.map(item => item.label)).toEqual(['기준안', '대안 A', '현재안 B'])
  })
  it('calculates faster alternatives and leaves a skipped origin unavailable', () => {
    const { scenario, study } = fixture()
    study.profiles[0].segments.forEach(segment => { segment.forwardSeconds -= 60; segment.reverseSeconds -= 60 })
    const changes = compareOperationJourneys(scenario, study).map(row => row.comparisons.at(-1)!.change)
    expect(changes.every(change => change.status === 'faster' && change.deltaMinutes === -2)).toBe(true)
    Object.assign(study.profiles[0], { serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: ['a', 'c'] })
    study.journeys![0].origin.stationId = 'b'
    const cols = compareOperationJourneys(scenario, study)[0].comparisons
    expect(cols[0].result.journey).not.toBeNull()
    expect(cols[1].result.journey).toBeNull()
    expect(cols[1].change).toMatchObject({ status: 'unavailable', deltaMinutes: null })
  })
})
