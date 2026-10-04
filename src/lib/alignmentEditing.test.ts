import { describe, expect, it } from 'vitest'
import { blankScenario, parseScenario } from './scenario'
import { appendAnchor, curveHandle, moveAnchor, moveCurveHandle, nearestRouteSegment, removeAnchor, selectedSegmentIndex, setSegmentCurved } from './alignment'
import { previewDrag, pushHistory, redoHistory, undoHistory, type History } from './history'
import { scenarioLineFeatures, scenarioPointFeatures, selectedScenarioSegmentFeature } from './mapFeatures'
import { getWarnings } from './warnings'
import { routeTileKeys } from './obstacleTiles'
import type { Coordinate, Scenario, ScenarioRoute, TrackSegment } from '../types'

const a: Coordinate = [127, 37], b: Coordinate = [127.02, 37]
function straight(): ScenarioRoute { return { id: 'route', name: '가상선', geometry: { type: 'LineString', coordinates: [a, b] }, stations: [{ id: 'station', name: '가상역', coordinate: a, connectsToStationId: 'same-name-facility-b' }] } }
function scenario(route = straight()): Scenario { return { ...blankScenario('fixture'), routes: [route] } }

describe('curve editing and shared rendered geometry', () => {
  it('converts a dragged midpoint to its quadratic control, exposing only anchors and the curve handle', () => {
    const route = moveCurveHandle(setSegmentCurved(straight(), 0, true), 0, [127.01, 37.01])
    const handle = curveHandle(route.alignment!, 0)!
    expect(handle[0]).toBeCloseTo(127.01, 12)
    expect(handle[1]).toBeCloseTo(37.01, 12)
    expect(route.alignment!.controls[0]![1]).toBeCloseTo(37.02, 12)
    const points = scenarioPointFeatures(scenario(route)).features
    expect(points.filter(p => p.properties!.kind === 'vertex')).toHaveLength(2)
    expect(points.filter(p => p.properties!.kind === 'control')).toHaveLength(1)
    expect(points.filter(p => p.properties!.kind === 'station')).toHaveLength(1)
    expect(points.length).toBeLessThan(route.geometry.coordinates.length)
    expect(scenarioLineFeatures(scenario(route)).features[0].geometry).toEqual(route.geometry)
    expect(selectedScenarioSegmentFeature(scenario(route), 0).features[0].geometry).toEqual(route.geometry)
  })
  it('edits only the selected anchor segment and maps a hit on a sampled curve back to that segment', () => {
    const extended = appendAnchor(straight(), [127.04, 37])
    const curved = moveCurveHandle(setSegmentCurved(extended, 0, true), 0, [127.01, 37.01])
    expect(curved.alignment!.controls[1]).toBeNull()
    expect(nearestRouteSegment(curved, [127.01, 37.01])).toBe(0)
    expect(nearestRouteSegment(curved, [127.03, 37])).toBe(1)
    expect(selectedSegmentIndex(curved, { kind: 'control', index: 0 })).toBe(0)
    expect(selectedSegmentIndex(curved, { kind: 'vertex', index: 2 })).toBe(1)
    expect(selectedSegmentIndex(curved, { kind: 'station', index: 0 })).toBeNull()
    expect(() => moveAnchor(curved, 1000, a)).toThrow()
    expect(() => moveCurveHandle(extended, 0, a)).toThrow('먼저')
  })
  it('makes new extension and deletion bridge segments straight, retaining surviving controls and station links', () => {
    let route = appendAnchor(appendAnchor(straight(), [127.04, 37]), [127.06, 37])
    route = setSegmentCurved(setSegmentCurved(setSegmentCurved(route, 0, true), 1, true), 2, true)
    const removed = removeAnchor(route, 1)
    expect(removed.alignment!.controls).toEqual([null, route.alignment!.controls[2]])
    expect(removed.stations).toEqual(route.stations)
    expect(appendAnchor(removed, [127.08, 37]).alignment!.controls.at(-1)).toBeNull()
    expect(removeAnchor(route, 0).alignment!.controls).toEqual(route.alignment!.controls.slice(1))
    expect(removeAnchor(route, 3).alignment!.controls).toEqual(route.alignment!.controls.slice(0, -1))
    const only = { ...straight(), geometry: { type: 'LineString' as const, coordinates: [a] } }
    expect(removeAnchor(only, 0).geometry.coordinates).toEqual([])
  })
  it('changes crossing warnings and obstacle tile traversal using the same curve shown on the map', () => {
    const track: TrackSegment = { id: 'track', railway: 'rail', osmWayId: 1, sourceName: 'fixture', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', geometry: { type: 'LineString', coordinates: [[127.009, 37.005], [127.011, 37.005]] } }
    const original = straight(), curved = moveCurveHandle(setSegmentCurved(original, 0, true), 0, [127.01, 37.01])
    // Use a horizontal obstacle that crosses one side of the curve but not its straight chord.
    track.geometry.coordinates = [[127.002, 37.005], [127.006, 37.005]]
    expect(getWarnings(scenario(original), [track], {}, true).filter(w => w.type === 'planar_crossing')).toHaveLength(0)
    expect(getWarnings(scenario(curved), [track], {}, true).some(w => w.type === 'planar_crossing')).toBe(true)
    const grid = { origin: [127, 37] as Coordinate, tileSize: 0.005 }
    const traversed = (route: ScenarioRoute) => routeTileKeys(grid, route.geometry.coordinates.slice(1).map((point, i) => [route.geometry.coordinates[i], point]))
    expect(traversed(curved).some(key => key.endsWith('_1'))).toBe(true)
    expect(traversed(original).some(key => key.endsWith('_1'))).toBe(false)
  })
  it('records a complete curve drag once, restores metadata and samples with undo/redo, and keeps station changes', () => {
    const original = scenario(setSegmentCurved(straight(), 0, true))
    let history: History = { past: [], current: original, future: [] }
    for (let i = 1; i <= 5; i++) {
      const next = { ...original, routes: [moveCurveHandle(original.routes[0], 0, [127.01, 37 + i / 1000])] }
      history = previewDrag(history, next, original, i === 1)
    }
    expect(history.past).toHaveLength(1)
    const final = history.current
    history = undoHistory(history)
    expect(history.current).toEqual(original)
    history = redoHistory(history)
    expect(history.current).toEqual(final)
    const stationMoved = structuredClone(final)
    stationMoved.routes[0].stations[0].coordinate = [127.015, 37]
    stationMoved.routes[0].stations[0].connectsToStationId = 'other-facility'
    history = pushHistory(history, stationMoved)
    expect(undoHistory(history).current).toEqual(final)
    expect(redoHistory(undoHistory(history)).current).toEqual(stationMoved)
    expect(parseScenario(JSON.parse(JSON.stringify(history.current)))).toEqual(stationMoved)
  })
})
