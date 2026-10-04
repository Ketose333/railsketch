import { describe, expect, it } from 'vitest'
import { applyRoadPath, appendAnchor, moveAnchor, setSegmentCurved, translateRoute } from './alignment'
import { blankScenario, parseScenario } from './scenario'
import { alongCoordinate } from './stationAlong'
import { routeSegments } from './alignment'
import type { Coordinate, ScenarioRoute } from '../types'

const a: Coordinate = [127, 37.5], b: Coordinate = [127.01, 37.5]
const legacy = (): ScenarioRoute => ({ id: 'r', name: '노선', color: '#123456', geometry: { type: 'LineString', coordinates: [a, b] }, stations: [
  { id: 'on', name: '연결역', coordinate: a, along: { segment: 0, t: 0 }, connectsToStationId: 'existing' },
  { id: 'off', name: '선 밖 역', coordinate: [127.005, 37.51] },
] })
const reopen = (route: ScenarioRoute) => parseScenario(JSON.parse(JSON.stringify({ ...blankScenario('fixture'), routes: [route] }))).routes[0]

describe('노선 전체 평행 이동 (#73)', () => {
  it('legacy geometry와 선 밖 역을 같은 경위도 차이로 이동하고 연결과 필드 부재를 보존한다', () => {
    const original = legacy(), saved = structuredClone(original)
    const next = translateRoute(original, [0.2, 0.3])
    expect(next.geometry.coordinates).toEqual([[127.2, 37.8], [127.21000000000001, 37.8]])
    expect(next.stations[0]).toMatchObject({ coordinate: [127.2, 37.8], along: { segment: 0, t: 0 }, connectsToStationId: 'existing' })
    expect(next.stations[1].coordinate).toEqual([127.205, 37.809999999999995])
    expect(next.alignment).toBeUndefined()
    expect(next.color).toBe(original.color)
    expect(original).toEqual(saved)
    expect(reopen(next)).toEqual(next)
  })
  it('곡선 제어점과 앵커를 이동하고 같은 along에서 역을 다시 계산한다', () => {
    let original = setSegmentCurved(legacy(), 0, true)
    original.alignment!.controls[0] = [127.005, 37.505]
    // geometry와 along을 다시 일치시킨다.
    original = moveAnchor(original, 0, a)
    original.stations[0] = { ...original.stations[0], along: { segment: 0, t: 0.4 }, coordinate: alongCoordinate(routeSegments(original), { segment: 0, t: 0.4 }) }
    const saved = structuredClone(original)
    const next = translateRoute(original, [0.01, 0.02])
    expect(next.alignment!.controls[0]).toEqual([127.015, 37.525000000000006])
    expect(next.stations[0].along).toEqual(original.stations[0].along)
    expect(next.stations[0].coordinate).toEqual(alongCoordinate(routeSegments(next), next.stations[0].along!))
    expect(original).toEqual(saved)
    expect(reopen(next)).toEqual(next)
  })
  it('모든 도로 path를 해제하고 다른 곡선과 연결을 보존한다', () => {
    let original = appendAnchor(legacy(), [127.02, 37.5])
    original = setSegmentCurved(original, 1, true)
    original = applyRoadPath(original, 0, [a, [127.005, 37.505], b])
    const saved = structuredClone(original)
    const next = translateRoute(original, [0.1, 0.1])
    expect(next.alignment!.paths).toBeUndefined()
    expect(next.alignment!.controls[1]).not.toBeNull()
    expect(next.stations[0].connectsToStationId).toBe('existing')
    expect(original).toEqual(saved)
    expect(reopen(next)).toEqual(next)
  })
  it('WGS84 또는 곡선 지원 범위 밖이면 원본을 변경하지 않고 실패한다', () => {
    const original = legacy(), saved = structuredClone(original)
    for (const delta of [[100, 0], [0, 60], [NaN, 0], [0, Infinity]] as Coordinate[]) expect(() => translateRoute(original, delta)).toThrow()
    expect(original).toEqual(saved)
    const curved = setSegmentCurved(original, 0, true), curveSaved = structuredClone(curved)
    expect(() => translateRoute(curved, [0, 48])).toThrow()
    expect(curved).toEqual(curveSaved)
  })
  it('빈 선과 단일 앵커는 기존 호환을 유지한다', () => {
    for (const coordinates of [[], [a]] as Coordinate[][]) {
      const original = { ...legacy(), geometry: { type: 'LineString' as const, coordinates }, stations: [] }
      const next = translateRoute(original, [0.01, 0.01])
      expect(next.geometry.coordinates).toHaveLength(coordinates.length)
      expect(reopen(next)).toEqual(next)
    }
  })
})


it('WGS84 경계 부근 도로의 along 역은 해제 뒤 유효한 새 선에서 계산한다', () => {
  const west: Coordinate = [-179, 0], east: Coordinate = [-178, 0]
  const fixture: ScenarioRoute = { ...legacy(), geometry: { type: 'LineString', coordinates: [west, east] }, stations: [{ id: 'on', name: '역', coordinate: west, along: { segment: 0, t: 0.3 } }] }
  const original = applyRoadPath(fixture, 0, [west, [-179.9, 0], east])
  expect(original.stations[0].coordinate[0]).toBeLessThan(-179.8)
  const next = translateRoute(original, [-0.2, 0])
  expect(next.stations[0].coordinate[0]).toBeCloseTo(-178.9)
  expect(next.stations[0].along).toEqual({ segment: 0, t: 0.3 })
  expect(reopen(next)).toEqual(next)
})
