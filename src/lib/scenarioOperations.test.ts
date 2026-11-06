import { describe, expect, it } from 'vitest'
import { parseScenario } from './scenario'
import { pushHistory, redoHistory, undoHistory } from './history'

const evidence = { sourceName: '운영계획 검토 1판', sourceUrl: 'https://example.org/plan', baseYear: 2026, note: '검증용 가정' }
const fixture = () => {
  const stations = [{ id: 'west', name: '서쪽', coordinate: [127, 37] }, { id: 'east', name: '동쪽', coordinate: [127.01, 37] }]
  const geometry = { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] }
  const profile = { routeId: 'r', basis: { geometry, stations }, headwaySeconds: 600, dwellSeconds: 30, turnaroundStartSeconds: 120, turnaroundEndSeconds: 180, capacityPerTrain: 800, serviceStartMinutes: 300, serviceEndMinutes: 1500, segments: [{ fromStationId: 'west', toStationId: 'east', forwardSeconds: 240, reverseSeconds: 270 }], evidence }
  return { schemaVersion: 1, id: 'operations-fixture', name: '분석 저장 검증', updatedAt: '2026-10-18T00:00:00Z', dataVersion: '2026-10-01', routes: [{ id: 'r', name: '검토선', geometry, stations }], operationalStudy: { schemaVersion: 1, conditions: { serviceDate: '2026-10-19', periodStartMinutes: 420, periodEndMinutes: 540, accessMinutes: 5, egressMinutes: 7, transferWalkMinutes: 3, evidence }, profiles: [profile], snapshots: [{ label: '기준안', capturedAt: '2026-10-18T00:00:00Z', dataVersion: '2026-10-01', profiles: [profile], routeNames: { r: '기준 검토선' } }] } }
}

describe('운행 분석 저장 호환', () => {
  it('round-trips all assumptions, immutable baseline and provenance in schemaVersion 1', () => {
    const input = fixture()
    const parsed = parseScenario(JSON.parse(JSON.stringify(input)))
    expect(parsed).toEqual({ ...input, schemaVersion: 2 })
    input.operationalStudy.profiles[0].segments[0].forwardSeconds = 999
    expect((parsed as unknown as ReturnType<typeof fixture>).operationalStudy.profiles[0].segments[0].forwardSeconds).toBe(240)
  })
  it('accepts old files without adding fabricated analysis inputs', () => {
    const { operationalStudy: _study, ...legacy } = fixture()
    expect(parseScenario(legacy)).toEqual({ ...legacy, schemaVersion: 2 })
    expect(parseScenario(legacy)).not.toHaveProperty('operationalStudy')
  })
  it.each([
    (s: ReturnType<typeof fixture>) => { s.operationalStudy.profiles[0].headwaySeconds = 0 },
    (s: ReturnType<typeof fixture>) => { s.operationalStudy.conditions.accessMinutes = -1 },
    (s: ReturnType<typeof fixture>) => { s.operationalStudy.profiles[0].segments[0].fromStationId = 'unrelated-id' },
    (s: ReturnType<typeof fixture>) => { s.operationalStudy.profiles[0].evidence.sourceUrl = 'javascript:alert(1)' },
    (s: ReturnType<typeof fixture>) => { s.operationalStudy.conditions.serviceDate = '2026-02-30' },
  ])('rejects malformed analysis even when the drawing remains valid', mutate => {
    const value = structuredClone(fixture()); mutate(value)
    expect(() => parseScenario(value)).toThrow()
  })
  it('keeps profiles and baseline in undo/redo and survives station edits for explicit stale detection', () => {
    const original = parseScenario(fixture())
    const edited = structuredClone(original)
    edited.routes[0].stations[0].coordinate[0] += 0.001
    const history = pushHistory({ past: [], current: original, future: [] }, edited)
    expect(undoHistory(history).current).toEqual(original)
    expect(redoHistory(undoHistory(history)).current).toEqual(edited)
    expect(parseScenario(edited)).toEqual(edited)
    expect(edited).toHaveProperty('operationalStudy.snapshots.0.profiles.0.basis.stations.0.coordinate', [127, 37])
  })
})
