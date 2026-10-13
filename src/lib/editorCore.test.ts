import { describe, expect, it } from 'vitest'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import { appendAnchor, applyRoadPath, curveHandle, insertAnchor, moveAnchor, moveCurveHandle, parseAlignment, removeAnchor, routeAlignment, routeSegments, sampleAlignment, segmentShape, setSegmentShape, translateRoute } from './alignment'
import { parseScenario } from './scenario'
import { moveStation, placeStation, screenNearTest } from './stationEditing'
import { alongCoordinate, planarDistance, projectToSegments } from './stationAlong'
import { INTERCHANGE_ANCHOR_MESSAGE, linkInterchange, moveInterchangeStation, reconcileInterchanges, stationAnchorIndex, unlinkInterchange } from './interchanges'
import { pushHistory, redoHistory, undoHistory, type History } from './history'

const a: Coordinate = [127, 37], b: Coordinate = [127.02, 37], c: Coordinate = [127.04, 37]
const near = (a: Coordinate, b: Coordinate, metres = 0.01) => expect(planarDistance(a, b)).toBeLessThan(metres)
function route(id = 'a'): ScenarioRoute {
  return { id, name: id, color: '#168A68', geometry: { type: 'LineString', coordinates: [a, b, c] }, stations: [
    { id: `${id}-left`, name: '왼쪽역', coordinate: [127.005, 37], along: { segment: 0, t: 0.25 } },
    { id: `${id}-mid`, name: '중간역', coordinate: b, along: { segment: 1, t: 0 } },
    { id: `${id}-right`, name: '오른쪽역', coordinate: [127.035, 37], along: { segment: 1, t: 0.75 } },
  ] }
}
const scenario = (routes: ScenarioRoute[]): Scenario => ({ schemaVersion: 1, id: 'fixture', name: '검증', updatedAt: '2026-10-13T00:00:00Z', dataVersion: 'fixture', routes })
const saved = (value: Scenario) => parseScenario(JSON.parse(JSON.stringify(value)))

describe('mid-segment anchors and S curves', () => {
  it('inserts on the rendered straight line, remapping later stops without moving any stop', () => {
    const before = route(), after = insertAnchor(before, 0, [127.01, 37.002])
    expect(after.alignment!.anchors).toEqual([a, [127.01, 37], b, c])
    expect(after.stations[0].along!.segment).toBe(0)
    expect(after.stations[0].along!.t).toBeCloseTo(0.5, 10)
    expect(after.stations.slice(1).map(station => station.along)).toEqual([{ segment: 2, t: 0 }, { segment: 2, t: 0.75 }])
    before.stations.forEach((station, index) => near(after.stations[index].coordinate, station.coordinate))
    expect(before.geometry.coordinates).toEqual([a, b, c])
    expect(saved(scenario([after]))).toEqual(scenario([after]))
    expect(() => insertAnchor(before, 0, a)).toThrow('이미 앵커')
  })
  it('splits a road polyline in place and preserves endpoint paths and station positions', () => {
    const initial = applyRoadPath(route(), 0, [a, [127.004, 37.002], [127.01, 37.001], b])
    const after = insertAnchor(initial, 0, [127.007, 37.0015])
    expect(after.alignment!.paths?.[0]?.[0]).toEqual(a)
    expect(after.alignment!.paths?.[1]?.at(-1)).toEqual(b)
    const originalSamples = routeSegments(initial)[0], splitSamples = routeSegments(after).slice(0, 2)
    originalSamples.forEach(point => near(point, projectToSegments(splitSamples, point)!.coordinate))
    initial.stations.forEach(station => near(station.coordinate, after.stations.find(item => item.id === station.id)!.coordinate))
  })
  it('retains two editable curves after inserting a quadratic or cubic anchor', () => {
    for (const shape of ['curve', 's'] as const) {
      let before = setSegmentShape(route(), 0, shape)
      if (shape === 'curve') before = moveCurveHandle(before, 0, [127.01, 37.007])
      const projection = projectToSegments([routeSegments(before)[0]], [127.006, 37.004])!
      const after = insertAnchor(before, 0, projection.coordinate)
      expect(segmentShape(after, 0)).toBe(shape)
      expect(segmentShape(after, 1)).toBe(shape)
      expect(after.alignment!.anchors[1]).toEqual(projection.coordinate)
      const newSegments = routeSegments(after).slice(0, 2)
      routeSegments(before)[0].forEach(point => near(point, projectToSegments(newSegments, point)!.coordinate, 3))
      before.stations.forEach(station => near(station.coordinate, after.stations.find(item => item.id === station.id)!.coordinate, 3))
      expect(saved(scenario([after]))).toEqual(scenario([after]))
    }
  })
  it('uses independent cubic handles and keeps exclusive segment types through editing', () => {
    const s = setSegmentShape(route(), 0, 's')
    expect(s.geometry.coordinates.some(point => point[1] > a[1])).toBe(true)
    expect(s.geometry.coordinates.some(point => point[1] < a[1])).toBe(true)
    const originalSecond = curveHandle(s.alignment!, 0, 1)
    const moved = moveCurveHandle(s, 0, [127.005, 37.01], 0)
    expect(curveHandle(moved.alignment!, 0, 0)).toEqual([127.005, 37.01])
    expect(curveHandle(moved.alignment!, 0, 1)).toEqual(originalSecond)
    expect(curveHandle(moved.alignment!, 0, 2)).toBeNull()
    expect(() => moveCurveHandle(s, 0, a, 2)).toThrow()
    expect(appendAnchor(s, [127.06, 37]).alignment!.cubicControls).toHaveLength(3)
    expect(removeAnchor(s, 2).alignment!.cubicControls).toHaveLength(1)
    expect(translateRoute(s, [0.01, 0]).alignment!.cubicControls?.[0]?.[0][0]).toBeCloseTo(s.alignment!.cubicControls![0]![0][0] + 0.01)
    expect(setSegmentShape(s, 0, 'curve').alignment!.cubicControls).toBeUndefined()
    expect(applyRoadPath(s, 0, [a, b]).alignment!.cubicControls).toBeUndefined()
    expect(() => parseAlignment({ ...s.alignment, controls: [[127.01, 37], null] })).toThrow('S자')
    expect(() => parseAlignment({ ...s.alignment, paths: [[a, b], null] })).toThrow('도로')
    expect(() => parseAlignment({ ...s.alignment, cubicControls: [[[127.01, 37]], null] })).toThrow('S자')
  })
  it('samples a cubic with bounded approximation and refuses out-of-range curves', () => {
    const alignment = { anchors: [a, b], controls: [null], cubicControls: [[[127.004, 37.015], [127.016, 36.985]] as [Coordinate, Coordinate]] }
    const points = sampleAlignment(alignment)
    for (let step = 0; step <= 200; step++) {
      const t = step / 200, u = 1 - t
      const point: Coordinate = [0, 1].map(axis => u ** 3 * a[axis] + 3 * u * u * t * alignment.cubicControls[0][0][axis] + 3 * u * t * t * alignment.cubicControls[0][1][axis] + t ** 3 * b[axis]) as Coordinate
      expect(projectToSegments([points], point)!.distance).toBeLessThanOrEqual(2.001)
    }
    expect(points.length).toBeGreaterThan(20)
    expect(() => sampleAlignment({ ...alignment, cubicControls: [[[130, 37], b]] })).toThrow('구간이 너무 길')
    expect(saved(scenario([setSegmentShape(route(), 0, 's')]))).toEqual(scenario([setSegmentShape(route(), 0, 's')]))
  })
})

describe('station anchor snapping', () => {
  it('prioritizes a nearby exact anchor, including a sole anchor without extending the line', () => {
    const before = route(), point: Coordinate = [127.0199, 37.00001]
    const after = placeStation(before, point, () => true, { id: 'new', name: '새역' }, coordinate => planarDistance(coordinate, point) < 20)
    const station = after.route.stations.find(station => station.id === 'new')!
    expect(after.placement).toBe('anchor')
    expect(station.coordinate).toEqual(b)
    expect(station.along).toEqual({ segment: 1, t: 0 })
    const only: ScenarioRoute = { ...before, geometry: { type: 'LineString', coordinates: [a] }, stations: [] }
    const same = placeStation(only, a, () => true, { id: 'sole', name: '시작역' })
    expect(same.placement).toBe('anchor')
    expect(routeAlignment(same.route).anchors).toEqual([a])
    expect(same.route.stations[0].along).toBeUndefined()
    expect(moveStation(same.route, 0, [127.0001, 37.0001], () => true).stations[0].coordinate).toEqual(a)
  })
  it('allows a smaller anchor radius and snaps dragging to exact endpoints', () => {
    const project = (coordinate: Coordinate) => ({ x: (coordinate[0] - 127) * 10000, y: (coordinate[1] - 37) * 10000 })
    const test = screenNearTest(project, { x: 15, y: 0 }, 14)
    expect(test(a)).toBe(false)
    expect(screenNearTest(project, { x: 15, y: 0 })(a)).toBe(true)
    expect(screenNearTest(project, { x: 0, y: 0 }, -1)(a)).toBeNull()
    const moved = moveStation(route(), 0, [127.0199, 37], coordinate => coordinate[0] === b[0])
    expect(moved.stations.find(station => station.id === 'a-left')!.along).toEqual({ segment: 1, t: 0 })
    expect(moved.stations.find(station => station.id === 'a-left')!.coordinate).toEqual(b)
  })
})

describe('explicit virtual transfer stations', () => {
  const linked = () => linkInterchange(scenario([route('a'), route('b'), route('c')]), 'a', 'a-left', 'b', 'b-mid')
  it('pins to one target coordinate and name while keeping IDs, links and other route anchors', () => {
    const initial = scenario([route('a'), { ...route('b'), stations: route('b').stations.map(station => station.id === 'b-mid' ? { ...station, connectsToStationId: 'baseline' } : station) }])
    const result = linkInterchange(initial, 'a', 'a-left', 'b', 'b-mid')
    const source = result.routes[0].stations.find(station => station.id === 'a-left')!, target = result.routes[1].stations.find(station => station.id === 'b-mid')!
    expect(source.interchangeId).toBe(target.interchangeId)
    expect(source.name).toBe(target.name)
    expect(source.coordinate).toEqual(b)
    expect(stationAnchorIndex(result.routes[0], source)).not.toBeNull()
    expect(target.connectsToStationId).toBe('baseline')
    expect(result.routes[0].color).toBe('#168A68')
    expect(initial.routes[0].stations[0].interchangeId).toBeUndefined()
    expect(saved(result)).toEqual(result)
  })
  it('moves all junction anchors, keeps distant anchors, and roundtrips through undo/redo', () => {
    const before = linked(), target: Coordinate = [127.022, 37.004]
    const moved = moveInterchangeStation(before, 'a', 'a-left', target)
    for (const route of moved.routes.slice(0, 2)) {
      const station = route.stations.find(station => station.interchangeId)!
      expect(station.coordinate).toEqual(target)
      expect(alongCoordinate(routeSegments(route), station.along!)).toEqual(target)
      expect(routeAlignment(route).anchors[0]).toEqual(a)
      expect(routeAlignment(route).anchors.at(-1)).toEqual(c)
    }
    expect(moved.routes[2]).toEqual(before.routes[2])
    const history: History = pushHistory({ past: [], current: before, future: [] }, moved)
    expect(undoHistory(history).current).toEqual(before)
    expect(redoHistory(undoHistory(history)).current).toEqual(moved)
    expect(saved(moved)).toEqual(moved)
  })
  it('reconciles names and geometry moves while rejecting removal of a transfer anchor', () => {
    const before = linked(), selected = before.routes[0].stations.find(station => station.id === 'a-left')!
    const renamed: Scenario = { ...before, routes: before.routes.map(route => route.id === 'a' ? { ...route, stations: route.stations.map(station => station.id === selected.id ? { ...station, name: '통합역' } : station) } : route) }
    expect(reconcileInterchanges(before, renamed, 'a').routes[1].stations.find(station => station.interchangeId)!.name).toBe('통합역')
    const index = stationAnchorIndex(before.routes[0], selected)!
    const edited = { ...before, routes: [moveAnchor(before.routes[0], index, [127.023, 37.002]), ...before.routes.slice(1)] }
    expect(reconcileInterchanges(before, edited, 'a').routes[1].stations.find(station => station.interchangeId)!.coordinate).toEqual([127.023, 37.002])
    const removed = { ...before, routes: [removeAnchor(before.routes[0], index), ...before.routes.slice(1)] }
    expect(() => reconcileInterchanges(before, removed, 'a')).toThrow(INTERCHANGE_ANCHOR_MESSAGE)
  })
  it('clears singleton membership after unlinking or station/route deletion', () => {
    const before = linked()
    expect(unlinkInterchange(before, 'a', 'a-left').routes.flatMap(route => route.stations).every(station => !station.interchangeId)).toBe(true)
    const removedRoute = { ...before, routes: before.routes.filter(route => route.id !== 'a') }
    expect(reconcileInterchanges(before, removedRoute, 'a').routes.flatMap(route => route.stations).every(station => !station.interchangeId)).toBe(true)
    const removedStop = { ...before, routes: before.routes.map(route => route.id === 'a' ? { ...route, stations: route.stations.filter(station => station.id !== 'a-left') } : route) }
    expect(saved(reconcileInterchanges(before, removedStop, 'a'))).toEqual(reconcileInterchanges(before, removedStop, 'a'))
  })
  it('merges groups only when explicit, refusing two members of the same route', () => {
    const before = linked()
    const merged = linkInterchange(before, 'c', 'c-mid', 'a', 'a-left')
    expect(merged.routes.flatMap(route => route.stations).filter(station => station.interchangeId)).toHaveLength(3)
    expect(saved(merged)).toEqual(merged)
    expect(() => linkInterchange(before, 'a', 'a-right', 'b', 'b-mid')).toThrow('같은 노선')
    expect(() => linkInterchange(before, 'a', 'a-left', 'a', 'a-right')).toThrow('다른 노선')
  })
  it('reconciles a route with several junctions moved together in one edit', () => {
    let before = linked()
    before = linkInterchange(before, 'a', 'a-right', 'c', 'c-mid')
    const next = { ...before, routes: [translateRoute(before.routes[0], [0.001, 0.002]), ...before.routes.slice(1)] }
    const moved = reconcileInterchanges(before, next, 'a')
    for (const station of moved.routes[0].stations.filter(station => station.interchangeId)) {
      for (const peer of moved.routes.flatMap(route => route.stations).filter(peer => peer.interchangeId === station.interchangeId)) expect(peer.coordinate).toEqual(station.coordinate)
    }
    expect(saved(moved)).toEqual(moved)
  })
  it('keeps separately named groups at the same anchor coherent without merging them', () => {
    let before = linked()
    // A separate stop at the same junction anchors a second explicit group.
    const anchorStation = before.routes[0].stations.find(station => station.id === 'a-left')!
    before = { ...before, routes: [{ ...before.routes[0], stations: [...before.routes[0].stations, { id: 'a-other', name: '다른환승역', coordinate: anchorStation.coordinate, along: anchorStation.along }] }, ...before.routes.slice(1)] }
    before = linkInterchange(before, 'c', 'c-left', 'a', 'a-other')
    const groupA = before.routes[0].stations.find(station => station.id === 'a-left')!.interchangeId
    const groupB = before.routes[0].stations.find(station => station.id === 'a-other')!.interchangeId
    expect(groupA).not.toBe(groupB)
    const moved = moveInterchangeStation(before, 'a', 'a-left', [127.023, 37.003])
    const peers = moved.routes.flatMap(route => route.stations).filter(station => station.interchangeId)
    expect(peers).toHaveLength(4)
    peers.forEach(station => expect(station.coordinate).toEqual([127.023, 37.003]))
    expect(new Set(peers.map(station => station.interchangeId)).size).toBe(2)
    expect(saved(moved)).toEqual(moved)
  })
  it('rejects malformed, inconsistent and unanchored transfer groups on import', () => {
    const before = linked()
    for (const mutate of [
      (value: Scenario) => { value.routes[0].stations.find(station => station.interchangeId)!.interchangeId = '' },
      (value: Scenario) => { value.routes[0].stations.find(station => station.interchangeId)!.name = '다른역' },
      (value: Scenario) => { delete value.routes[0].stations.find(station => station.interchangeId)!.along },
      (value: Scenario) => { value.routes[0].stations.find(station => station.id === 'a-right')!.interchangeId = value.routes[0].stations.find(station => station.interchangeId)!.interchangeId },
    ]) {
      const bad = structuredClone(before); mutate(bad)
      expect(() => saved(bad)).toThrow()
    }
    const singleton = structuredClone(before)
    delete singleton.routes[0].stations.find(station => station.interchangeId)!.interchangeId
    expect(() => saved(singleton)).toThrow('두 개 이상')
  })
})
