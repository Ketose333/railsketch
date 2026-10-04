import { describe, expect, it } from 'vitest'
import { blankScenario, parseScenario } from './scenario'
import { appendAnchor, connectStationToCoordinate, MAX_ALIGNMENT_POINTS, moveCurveHandle, parseAlignment, routeAlignment, routeSegments, sampleAlignment, setSegmentCurved } from './alignment'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'

const a: Coordinate = [127, 37], b: Coordinate = [127.02, 37]
function straight(): ScenarioRoute { return { id: 'route', name: '가상선', geometry: { type: 'LineString', coordinates: [a, b] }, stations: [{ id: 'station', name: '가상역', coordinate: a, connectsToStationId: 'same-name-facility-b' }] } }
function scenario(route = straight()): Scenario { return { ...blankScenario('fixture'), routes: [route] } }
const quadratic = (a: Coordinate, c: Coordinate, b: Coordinate, t: number): Coordinate => [(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t ** 2 * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t ** 2 * b[1]]

describe('bounded quadratic alignment', () => {
  it('keeps blank, singleton and legacy straight geometry and metadata absence through JSON reopening', () => {
    for (const coordinates of [[], [a], [a, b]] as Coordinate[][]) {
      const original = scenario({ ...straight(), geometry: { type: 'LineString', coordinates } })
      const reopened = parseScenario(JSON.parse(JSON.stringify(original)))
      expect(reopened).toEqual(original)
      expect(reopened.routes[0].alignment).toBeUndefined()
      expect(sampleAlignment(routeAlignment(original.routes[0]))).toEqual(coordinates)
    }
  })
  it('samples deterministically and keeps dense analytic curve points within 2 metres of the polyline', () => {
    const c: Coordinate = [127.01, 37.02]
    const alignment = { anchors: [a, b], controls: [c] }
    const points = sampleAlignment(alignment)
    expect(points).toEqual(sampleAlignment(alignment))
    expect(points[0]).toEqual(a)
    expect(points.at(-1)).toEqual(b)
    expect(points.length).toBeGreaterThan(2)
    const scale = (p: Coordinate): Coordinate => [(p[0] - a[0]) * 111195 * Math.cos(37 * Math.PI / 180), (p[1] - a[1]) * 111195]
    const projected = points.map(scale)
    let max = 0
    for (let step = 0; step <= 1000; step++) {
      const p = scale(quadratic(a, c, b, step / 1000))
      const distance = Math.min(...projected.slice(1).map((end, i) => {
        const start = projected[i], dx = end[0] - start[0], dy = end[1] - start[1]
        const t = Math.max(0, Math.min(1, ((p[0] - start[0]) * dx + (p[1] - start[1]) * dy) / (dx * dx + dy * dy)))
        return Math.hypot(p[0] - start[0] - t * dx, p[1] - start[1] - t * dy)
      }))
      max = Math.max(max, distance)
    }
    expect(max).toBeLessThanOrEqual(2.001)
  })
  it('does not flatten coincident endpoints or collinear overshoot to a zero-length chord', () => {
    const closed = sampleAlignment({ anchors: [a, a], controls: [[127.02, 37.02]] })
    expect(closed.length).toBeGreaterThan(2)
    expect(closed.some(p => p[1] > 37)).toBe(true)
    const overshoot = sampleAlignment({ anchors: [a, [127.001, 37]], controls: [[127.02, 37]] })
    expect(Math.max(...overshoot.map(p => p[0]))).toBeGreaterThan(127.001)
    expect(sampleAlignment({ anchors: [a, a], controls: [a] })).toEqual([a, a])
  })
  it('rejects missing controls, non-finite coordinates, wrong count and invalid WGS84 coordinates', () => {
    for (const value of [null, { anchors: [a, b], controls: [] }, { anchors: [[NaN, 37]], controls: [] }, { anchors: [[127, 91]], controls: [] }]) expect(() => parseAlignment(value)).toThrow()
  })
  it('rejects unsupported curved ranges while keeping the same legacy straight route valid', () => {
    for (const anchors of [[[127, 86], [127.01, 86]], [[127, 37], [130, 37]], [[179, 37], [-179, 37]]] as Coordinate[][]) {
      const original = { ...straight(), geometry: { type: 'LineString' as const, coordinates: anchors } }
      expect(parseScenario(scenario(original)).routes[0]).toEqual(original)
      expect(sampleAlignment(routeAlignment(original))).toEqual(anchors)
      expect(() => setSegmentCurved(original, 0, true)).toThrow('점을 추가')
      expect(original.alignment).toBeUndefined()
    }
  })
  it('preserves the original at the whole-route limit instead of silently truncating samples', () => {
    const anchors: Coordinate[] = Array.from({ length: MAX_ALIGNMENT_POINTS }, (_, i) => [127 + i / 100000, 37])
    const original = { ...straight(), geometry: { type: 'LineString' as const, coordinates: anchors } }
    const snapshot = structuredClone(original)
    expect(() => appendAnchor(original, [127.03, 37])).toThrow()
    const flat = setSegmentCurved(original, 0, true)
    expect(() => moveCurveHandle(flat, 0, [127.000005, 37.01])).toThrow('너무 많')
    expect(original).toEqual(snapshot)
    expect(flat.geometry.coordinates).toHaveLength(2000)
  })
  it('roundtrips alignment and geometry exactly and rejects mismatches without rewriting them', () => {
    const curved = moveCurveHandle(setSegmentCurved(straight(), 0, true), 0, [127.01, 37.01])
    const original = scenario(curved)
    expect(parseScenario(JSON.parse(JSON.stringify(original)))).toEqual(original)
    const mismatch = structuredClone(original)
    mismatch.routes[0].geometry.coordinates[1][1] += 0.000001
    expect(() => parseScenario(mismatch)).toThrow('일치하지')
    expect(mismatch.routes[0].geometry.coordinates[1][1]).not.toBe(original.routes[0].geometry.coordinates[1][1])
    const extra = { ...curved.alignment!, unknown: 'removed' }
    expect(parseAlignment(extra)).not.toHaveProperty('unknown')
  })
})

it('connecting a station inserts its exact baseline coordinate and remaps later stops onto the split route', () => {
  const route = { ...straight(), stations: [
    { id: 'before', name: '앞역', coordinate: [127.004, 37] as Coordinate, along: { segment: 0, t: 0.2 } },
    { id: 'connect', name: '가상역', coordinate: [127.01, 37] as Coordinate, along: { segment: 0, t: 0.5 } },
    { id: 'after', name: '뒷역', coordinate: [127.016, 37] as Coordinate, along: { segment: 0, t: 0.8 } },
  ] }
  const baseline: Coordinate = [127.01, 37.001]
  const next = connectStationToCoordinate(route, 1, 'baseline-1', '기존역', baseline)
  const connected = next.stations.find(station => station.id === 'connect')!
  const before = next.stations.find(station => station.id === 'before')!
  const after = next.stations.find(station => station.id === 'after')!
  expect(next.alignment?.anchors).toContainEqual(baseline)
  expect(connected).toMatchObject({ coordinate: baseline, connectsToStationId: 'baseline-1', along: { segment: 1, t: 0 } })
  expect(before.along).toEqual({ segment: 0, t: 0.4 })
  expect(after.along?.segment).toBe(1)
  expect(after.along?.t).toBeCloseTo(0.6)
  expect(next.geometry.coordinates).toContainEqual(baseline)
  expect(routeSegments(next)[connected.along!.segment][0]).toEqual(baseline)
})
