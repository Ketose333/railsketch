import { describe, expect, it } from 'vitest'
import { appendAnchor, applyRoadPath, curveHandle, hasRoadPath, moveAnchor, moveCurveHandle, nearestRouteSegment, parseAlignment, removeAnchor, sampleAlignment, setSegmentCurved } from './alignment'
import { pushHistory, redoHistory, undoHistory, type History } from './history'
import { scenarioPointFeatures } from './mapFeatures'
import { blankScenario, parseScenario } from './scenario'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'

const a: Coordinate = [127, 37], b: Coordinate = [127.02, 37], c: Coordinate = [127.04, 37]
const road: Coordinate[] = [a, [127.005, 37.003], [127.012, 37.004], [127.018, 37.001], b]
function route(): ScenarioRoute {
  let next: ScenarioRoute = { id: 'route', name: '가상선', color: '#123456', geometry: { type: 'LineString', coordinates: [] }, stations: [{ id: 's', name: '역', coordinate: [127.01, 37.002], connectsToStationId: 'x' }] }
  for (const point of [a, b, c]) next = appendAnchor(next, point)
  return next
}
const scenario = (value: ScenarioRoute): Scenario => ({ ...blankScenario('fixture'), routes: [value] })

describe('road reference paths on the alignment (#59)', () => {
  it('composes geometry from paths, Bezier and straight segments deterministically', () => {
    const curved = setSegmentCurved(route(), 1, true)
    const withRoad = applyRoadPath(curved, 0, road)
    expect(withRoad.alignment!.paths).toEqual([road, null])
    expect(withRoad.alignment!.controls[0]).toBeNull()
    expect(withRoad.alignment!.controls[1]).not.toBeNull()
    expect(withRoad.geometry.coordinates.slice(0, road.length)).toEqual(road)
    expect(withRoad.geometry.coordinates).toEqual(sampleAlignment(withRoad.alignment!))
    expect(withRoad.color).toBe('#123456')
    expect(withRoad.stations).toEqual(route().stations)
    expect(withRoad.name).toBe('가상선')
    expect(hasRoadPath(withRoad, 0)).toBe(true)
    expect(hasRoadPath(withRoad, 1)).toBe(false)
  })

  it('replaces a curve with the road path and never exposes interior road points as edit handles', () => {
    const value = applyRoadPath(moveCurveHandle(setSegmentCurved(route(), 0, true), 0, [127.01, 37.01]), 0, road)
    expect(curveHandle(value.alignment!, 0)).toBeNull()
    const points = scenarioPointFeatures(scenario(value)).features
    expect(points.filter(point => point.properties!.kind === 'vertex')).toHaveLength(3)
    expect(points.filter(point => point.properties!.kind === 'control')).toHaveLength(0)
    expect(nearestRouteSegment(value, [127.012, 37.004])).toBe(0)
    expect(() => moveCurveHandle(value, 0, [127.01, 37.01])).toThrow('먼저')
  })

  it('rejects paths whose ends do not exactly match the segment anchors', () => {
    expect(() => applyRoadPath(route(), 0, [[127.0000001, 37], b])).toThrow('양끝')
    expect(() => applyRoadPath(route(), 0, [a, c])).toThrow('양끝')
    expect(() => applyRoadPath(route(), 0, [a])).toThrow()
    expect(() => applyRoadPath(route(), 5, road)).toThrow()
  })

  it('clears only the explicitly affected paths on curve/straight toggles and anchor edits', () => {
    const second: Coordinate[] = [b, [127.03, 37.002], c]
    const both = applyRoadPath(applyRoadPath(route(), 0, road), 1, second)
    expect(setSegmentCurved(both, 0, false).alignment!.paths).toEqual([null, second])
    expect(setSegmentCurved(both, 0, true).alignment!.paths).toEqual([null, second])
    expect(moveAnchor(both, 0, [126.999, 37]).alignment!.paths).toEqual([null, second])
    expect(moveAnchor(both, 2, [127.041, 37]).alignment!.paths).toEqual([road, null])
    expect(moveAnchor(both, 1, [127.021, 37]).alignment!.paths).toBeUndefined()
    expect(appendAnchor(both, [127.06, 37]).alignment!.paths).toEqual([road, second, null])
    expect(removeAnchor(both, 0).alignment!.paths).toEqual([second])
    expect(removeAnchor(both, 2).alignment!.paths).toEqual([road])
    expect(removeAnchor(both, 1).alignment!.paths).toBeUndefined()
    expect(removeAnchor(both, 1).geometry.coordinates).toEqual([a, c])
    // 역 이동·연결과 색상은 도로 경로와 독립이다.
    expect(moveAnchor(both, 0, [126.999, 37]).stations).toEqual(both.stations)
  })

  it('keeps legacy alignments without paths unchanged and drops an all-null paths field canonically', () => {
    const legacy = route()
    expect('paths' in legacy.alignment!).toBe(false)
    expect('paths' in parseAlignment(legacy.alignment)).toBe(false)
    const cleared = setSegmentCurved(applyRoadPath(legacy, 0, road), 0, false)
    expect('paths' in cleared.alignment!).toBe(false)
  })

  it('validates paths when reading files and rejects silent geometry mismatches', () => {
    const value = applyRoadPath(route(), 0, road)
    const saved = JSON.parse(JSON.stringify(scenario(value)))
    expect(parseScenario(saved).routes[0]).toEqual(value)
    const mismatch = structuredClone(saved); mismatch.routes[0].geometry.coordinates[1] = [127.005, 37.0031]
    expect(() => parseScenario(mismatch)).toThrow('일치하지')
    const bad = (mutate: (alignment: Record<string, any>) => void) => { const copy = structuredClone(saved); mutate(copy.routes[0].alignment); return copy }
    expect(() => parseScenario(bad(alignment => { alignment.paths = [road] }))).toThrow('도로 참고')
    expect(() => parseScenario(bad(alignment => { alignment.paths[0][0] = [127.0001, 37] }))).toThrow('도로 참고')
    expect(() => parseScenario(bad(alignment => { alignment.paths[0] = [a] }))).toThrow('도로 참고')
    expect(() => parseScenario(bad(alignment => { alignment.paths[0][2] = [500, 37] }))).toThrow('도로 참고')
    expect(() => parseScenario(bad(alignment => { alignment.controls[0] = [127.01, 37.01] }))).toThrow('도로 참고')
    expect(() => parseScenario(bad(alignment => { alignment.paths = 'road' }))).toThrow('도로 참고')
  })

  it('keeps the 2000 point total limit and preserves the original on failure', () => {
    const interior = (count: number) => Array.from({ length: count }, (_, i): Coordinate => [127 + (i + 1) * 0.000005, 37.001])
    const original = route()
    // 경로 자체 2000점 초과, 그리고 다른 구간과 합쳐 전체 2000점 초과 모두 거절.
    expect(() => applyRoadPath(original, 0, [a, ...interior(2000), b])).toThrow('너무 많습니다')
    expect(() => applyRoadPath(original, 0, [a, ...interior(1998), b])).toThrow('너무 많습니다')
    expect(applyRoadPath(original, 0, [a, ...interior(1997), b]).geometry.coordinates).toHaveLength(2000)
    expect(original.alignment!.paths).toBeUndefined()
  })

  it('records one apply as one undo step and restores through redo', () => {
    const base = scenario(route())
    const applied: Scenario = { ...base, routes: [applyRoadPath(base.routes[0], 0, road)] }
    const history: History = pushHistory({ past: [], current: base, future: [] }, applied)
    expect(history.past).toHaveLength(1)
    const undone = undoHistory(history)
    expect(undone.current.routes[0].alignment!.paths).toBeUndefined()
    expect(redoHistory(undone).current.routes[0].alignment!.paths).toEqual([road, null])
  })
})
