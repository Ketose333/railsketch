import { describe, expect, it } from 'vitest'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import * as operations from './operationsAnalysis'
import type { OperationProfile, OperationsStudy } from './operationsAnalysis'

type ServiceProfile = OperationProfile & { serviceId: string; serviceName: string; serviceKind: 'local' | 'express'; stopStationIds: string[] }
const evidence = { sourceName: '일반·급행 운행 검토', sourceUrl: null, baseYear: 2026, note: '별도 입력한 계획 가정' }
function route(id = 'physical'): ScenarioRoute {
  const coordinates: Coordinate[] = Array.from({ length: 5 }, (_, index) => [127 + index * .001, 37])
  return { id, name: `${id} 노선`, geometry: { type: 'LineString', coordinates: [coordinates[0], coordinates[4]] }, stations: coordinates.map((coordinate, index) => ({ id: `${id}-${index}`, name: `역${index}`, coordinate, along: { segment: 0, t: index / 4 } })) }
}
function profile(input = route()): OperationProfile {
  return { routeId: input.id, basis: operations.routeBasis(input), headwaySeconds: 600, dwellSeconds: 30, turnaroundStartSeconds: 60, turnaroundEndSeconds: 90, capacityPerTrain: 1000, serviceStartMinutes: 360, serviceEndMinutes: 1440, segments: input.stations.slice(1).map((station, index) => ({ fromStationId: input.stations[index].id, toStationId: station.id, forwardSeconds: 100, reverseSeconds: 120 })), evidence: structuredClone(evidence) }
}
function express(input = route()): ServiceProfile {
  return { ...profile(input), serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: [input.stations[0].id, input.stations[2].id, input.stations[4].id], segments: profile(input).segments.map(segment => ({ ...segment, forwardSeconds: 60, reverseSeconds: 90 })) }
}
const study = (profiles: OperationProfile[] = [profile(), express()]): OperationsStudy => ({ schemaVersion: 1, conditions: { serviceDate: '2026-10-21', periodStartMinutes: 420, periodEndMinutes: 480, accessMinutes: 5, egressMinutes: 3, transferWalkMinutes: 4, evidence: structuredClone(evidence) }, profiles, snapshots: [] })
const endpoint = (index: number, routeId = 'physical') => ({ routeId, stationId: `${routeId}-${index}` })
const scenario = (routes = [route()]): Scenario => ({ schemaVersion: 1, id: 'services', name: '일반·급행', dataVersion: 'fixture', updatedAt: '2026-10-21T00:00:00.000Z', routes })

describe('service patterns sharing physical infrastructure', () => {
  it('preserves legacy JSON without injecting service metadata and supplies stable effective helpers', () => {
    const legacy = profile(), input = study([legacy])
    expect(operations.parseOperationsStudy(input)).toEqual(input)
    expect(operations.serviceKey(legacy)).toBe(JSON.stringify(['physical', null]))
    expect(operations.profileLabel(legacy)).toBe('일반')
    expect(operations.profileStopIds(legacy)).toEqual(legacy.basis.stations.map(station => station.id))
  })
  it('round-trips independent service profiles and keeps all physical running sections', () => {
    const input = study(), parsed = operations.parseOperationsStudy(input)
    expect(parsed).toEqual(input)
    expect(parsed.profiles[1].segments).toHaveLength(4)
    expect(operations.serviceKey(parsed.profiles[1])).toBe(JSON.stringify(['physical', 'express']))
    expect(operations.profileLabel(parsed.profiles[1])).toBe('급행')
    const stops = operations.profileStopIds(parsed.profiles[1]); stops.pop()
    expect(operations.profileStopIds(parsed.profiles[1])).toHaveLength(3)
    expect(parsed.profiles[1]).not.toBe(input.profiles[1])
  })
  it.each(['missing-field', 'blank-id', 'blank-name', 'invalid-kind', 'reordered', 'duplicate-stop', 'unknown-stop', 'missing-first', 'missing-last', 'local-skips', 'duplicate-key', 'mismatched-basis', 'zero-pass-time'] as const)('rejects malformed service declarations: %s', mode => {
    const input = study(), value = input.profiles[1] as ServiceProfile
    if (mode === 'missing-field') delete (value as Partial<ServiceProfile>).serviceName
    else if (mode === 'blank-id') value.serviceId = ''
    else if (mode === 'blank-name') value.serviceName = ' '
    else if (mode === 'invalid-kind') (value as unknown as { serviceKind: string }).serviceKind = 'other'
    else if (mode === 'reordered') value.stopStationIds = ['physical-0', 'physical-4', 'physical-2']
    else if (mode === 'duplicate-stop') value.stopStationIds.splice(1, 0, 'physical-2')
    else if (mode === 'unknown-stop') value.stopStationIds[1] = 'unknown'
    else if (mode === 'missing-first') value.stopStationIds.shift()
    else if (mode === 'missing-last') value.stopStationIds.pop()
    else if (mode === 'local-skips') value.serviceKind = 'local'
    else if (mode === 'duplicate-key') input.profiles.push(structuredClone(value))
    else if (mode === 'mismatched-basis') value.basis.stations[1].coordinate[0] += .01
    else value.segments[1].forwardSeconds = 0
    expect(() => operations.parseOperationsStudy(input)).toThrow()
  })
  it('calculates intermediate stopped dwell only while retaining supplied time through every physical section', () => {
    const input = study(), before = JSON.stringify(input)
    const result = operations.analyzeOperations([route()], input, endpoint(0), endpoint(4))
    expect(result.issues).toEqual([])
    expect(result.routes).toMatchObject([{ routeId: 'physical', forwardSeconds: 490, reverseSeconds: 570 }, { routeId: 'physical', serviceId: 'express', serviceName: '급행', forwardSeconds: 270, reverseSeconds: 390 }])
    expect(result.journey).toMatchObject({ waitMinutes: 5, inVehicleMinutes: 4.5, transferMinutes: 0, transfers: 0, legs: [{ serviceId: 'express', fromStationId: 'physical-0', toStationId: 'physical-4', seconds: 270 }] })
    const reverse = operations.analyzeOperations([route()], input, endpoint(4), endpoint(0))
    expect(reverse.journey?.inVehicleMinutes).toBe(6.5)
    expect(JSON.stringify(input)).toBe(before)
  })
  it('never boards or alights an express at a passed physical station', () => {
    for (const [from, to] of [[1, 4], [0, 1], [3, 1]]) {
      const result = operations.analyzeOperations([route()], study([express()]), endpoint(from), endpoint(to))
      expect(result.routes[0].valid).toBe(true)
      expect(result.journey).toBeNull()
    }
  })
  it('does not walk an explicit interchange from or to a station every service on its route passes', () => {
    const a = route('a'), b = route('b')
    a.stations[1].interchangeId = 'hub'; b.stations[1].interchangeId = 'hub'
    const input = study([express(a), profile(b)])
    expect(operations.analyzeOperations([a, b], input, endpoint(1, 'a'), endpoint(4, 'b')).journey).toBeNull()
    expect(operations.analyzeOperations([a, b], input, endpoint(4, 'b'), endpoint(1, 'a')).journey).toBeNull()
    expect(operations.analyzeOperations([a, b], input, endpoint(1, 'b'), endpoint(1, 'a')).journey).toBeNull()
    expect(operations.analyzeOperations([a, b], input, endpoint(1, 'b'), endpoint(4, 'b')).journey).not.toBeNull()
  })
  it('changes service at one physical stop with zero walking, a new wait and separate journey legs', () => {
    const input = study(); input.profiles[1].headwaySeconds = 120
    const result = operations.analyzeOperations([route()], input, endpoint(1), endpoint(4))
    expect(result.issues).toEqual([])
    expect(result.journey).toMatchObject({ waitMinutes: 6, inVehicleMinutes: 220 / 60, transferMinutes: 0, transfers: 1, legs: [{ routeId: 'physical', fromStationId: 'physical-1', toStationId: 'physical-2', seconds: 100 }, { routeId: 'physical', serviceId: 'express', fromStationId: 'physical-2', toStationId: 'physical-4', seconds: 120 }] })
  })
  it('does not infer combined headways or join services on unrelated physical routes', () => {
    const input = study(); input.profiles[1].segments = structuredClone(input.profiles[0].segments); (input.profiles[1] as ServiceProfile).stopStationIds = input.profiles[0].basis.stations.map(station => station.id)
    expect(operations.analyzeOperations([route()], input, endpoint(0), endpoint(4)).journey?.waitMinutes).toBe(5)
    const a = route('a'), b = route('b'), both = study([express(a), express(b)])
    expect(() => operations.parseOperationsStudy(both)).not.toThrow()
    const result = operations.analyzeOperations([a, b], both, endpoint(0, 'a'), endpoint(4, 'b'))
    expect(result.routes.every(item => item.valid)).toBe(true)
    expect(result.journey).toBeNull()
  })
  it('freezes every service and validates explicit interchange membership once per physical route', () => {
    const a = route('a'), b = route('b')
    a.stations[2].interchangeId = 'hub'; b.stations[2].interchangeId = 'hub'
    const input = study([profile(a), express(a), profile(b), express(b)])
    const frozen = operations.snapshotOperations(scenario([a, b]), input, '기준안')
    expect(frozen.profiles).toHaveLength(4)
    expect(frozen.routeNames).toEqual({ a: 'a 노선', b: 'b 노선' })
    expect(operations.parseOperationsStudy({ ...input, snapshots: [frozen] }).snapshots[0]).toEqual(frozen)
    expect(operations.analyzeSnapshot(frozen, input.conditions, endpoint(0, 'a'), endpoint(4, 'b')).journey?.transferMinutes).toBe(4)
    input.profiles[1].headwaySeconds = 120
    expect(frozen.profiles[1].headwaySeconds).toBe(600)
  })
  it('blocks mixed-service analysis and snapshots when one declared service is incomplete or stale', () => {
    for (const change of [(p: OperationProfile) => { p.segments[1].forwardSeconds = 0 }, (p: OperationProfile) => { p.basis.geometry.coordinates[0][0] += .01 }]) {
      const input = study(); change(input.profiles[1])
      expect(operations.analyzeOperations([route()], input, endpoint(0), endpoint(4)).journey).toBeNull()
      expect(() => operations.snapshotOperations(scenario(), input, '기준안')).toThrow()
    }
  })
})
