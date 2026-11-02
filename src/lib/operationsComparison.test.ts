import { describe, expect, it } from 'vitest'
import type { Scenario } from '../types'
import { parseOperationsStudy, routeBasis, snapshotOperations, type JourneyResult, type OperationsStudy } from './operationsAnalysis'
import { compareOperationJourneys, explainJourneyChange } from './operationsComparison'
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
    (study: OperationsStudy) => { study.journeys![0].label = 'x'.repeat(101) },
    (study: OperationsStudy) => { study.journeys![0].origin.stationId = '' },
    (study: OperationsStudy) => { study.journeys![0].destination.routeId = 'x'.repeat(129) },
    (study: OperationsStudy) => { Object.assign(study.journeys![0], { unknown: true }) },
    (study: OperationsStudy) => { Object.assign(study.journeys![0].origin, { unknown: true }) },
    (study: OperationsStudy) => { study.journeys![0].destination = structuredClone(study.journeys![0].origin) },
  ])('rejects malformed or unbounded journey inputs', mutate => {
    const { study } = fixture(); mutate(study)
    expect(() => parseOperationsStudy(study)).toThrow()
  })
  it('accepts the maximum twenty questions with independent identities', () => {
    const { study } = fixture()
    study.journeys = Array.from({ length: 20 }, (_, index) => ({ ...study.journeys![0], id: String(index) }))
    expect(parseOperationsStudy(study).journeys).toHaveLength(20)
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
})
