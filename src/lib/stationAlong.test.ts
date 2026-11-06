import { describe, expect, it } from 'vitest'
import { appendAnchor, applyRoadPath, moveAnchor, moveCurveHandle, prependAnchor, removeAnchor, routeSegments, setSegmentCurved } from './alignment'
import { alongCoordinate, planarDistance, pointAtRatio, polylineLength, projectToSegments, sortStations, syncStations } from './stationAlong'
import { attachStation, moveStation, placeStation, remapStationSelection, UNMEASURABLE_MESSAGE } from './stationEditing'
import { parseScenario } from './scenario'
import type { Coordinate, ScenarioRoute, ScenarioStation } from '../types'

const A: Coordinate = [127, 37.5], B: Coordinate = [127.01, 37.5], C: Coordinate = [127.02, 37.505], D: Coordinate = [127.03, 37.5]
const empty = (): ScenarioRoute => ({ id: 'r', name: '가상', geometry: { type: 'LineString', coordinates: [] }, stations: [] })
const lineOf = (...points: Coordinate[]) => points.reduce((route, point) => appendAnchor(route, point), empty())
const withStations = (route: ScenarioRoute, stations: ScenarioStation[]) => ({ ...route, stations: syncStations(stations, routeSegments(route)) })
const on = (id: string, segment: number, t: number): ScenarioStation => ({ id, name: id, coordinate: [0, 0], along: { segment, t } })
const near = (a: Coordinate, b: Coordinate, metres = 0.01) => expect(planarDistance(a, b)).toBeLessThan(metres)
/** 역 좌표가 해당 구간의 실제 샘플 선 위에 있는지(투영 거리 거의 0). */
const onSegment = (route: ScenarioRoute, station: ScenarioStation) => {
  const projection = projectToSegments([routeSegments(route)[station.along!.segment]], station.coordinate)!
  expect(projection.distance).toBeLessThan(0.01)
}
const ids = (route: ScenarioRoute) => route.stations.map(station => station.id)

describe('along length and projection (#68)', () => {
  it('uses latitude-corrected planar length', () => {
    const east = planarDistance([0, 60], [1, 60]), north = planarDistance([0, 60], [0, 61])
    expect(east / north).toBeCloseTo(0.5, 3)
  })

  it('round-trips ratio and projection on multi-point lines and pins the ends exactly', () => {
    const points: Coordinate[] = [A, [127.004, 37.503], [127.01, 37.5], [127.012, 37.508]]
    expect(pointAtRatio(points, 0)).toEqual(A)
    expect(pointAtRatio(points, 1)).toEqual([127.012, 37.508])
    for (const t of [0.1, 0.33, 0.5, 0.77, 0.95]) {
      const point = pointAtRatio(points, t)
      const projection = projectToSegments([points], point)!
      expect(projection.along.segment).toBe(0)
      expect(projection.along.t).toBeCloseTo(t, 9)
      expect(projection.distance).toBeLessThan(1e-6)
      near(projection.coordinate, point)
    }
    // t 는 꼭짓점 수가 아니라 길이 비율이다: 길이 1:3 인 두 꼭짓점 사이에서 t=0.25 는 가운데 꼭짓점.
    const uneven: Coordinate[] = [A, [127.001, 37.5], [127.004, 37.5]]
    near(pointAtRatio(uneven, 0.25), [127.001, 37.5])
    expect(polylineLength(uneven)).toBeCloseTo(planarDistance(A, [127.004, 37.5]), 6)
  })

  it('places stations on straight, Bezier and road path segments', () => {
    let route = setSegmentCurved(lineOf(A, B, C, D), 0, true)
    route = moveCurveHandle(route, 0, [127.005, 37.503])
    route = applyRoadPath(route, 1, [B, [127.013, 37.508], [127.018, 37.507], C])
    route = withStations(route, [on('s0', 0, 0.5), on('s1', 1, 0.5), on('s2', 2, 0.25)])
    for (const station of route.stations) onSegment(route, station)
    // 도로 path 구간의 중간 역은 path 의 꼭짓점 사이에 놓인다(직선 B-C 중점이 아님).
    expect(planarDistance(route.stations[1].coordinate, [(B[0] + C[0]) / 2, (B[1] + C[1]) / 2])).toBeGreaterThan(50)
    expect(alongCoordinate(routeSegments(route), { segment: 2, t: 0 })).toEqual(C)
  })

  it('sorts by (segment, t) and keeps off-line stations after in their relative order', () => {
    const off = (id: string): ScenarioStation => ({ id, name: id, coordinate: A })
    expect(sortStations([off('x'), on('c', 1, 0.2), on('a', 0, 0.9), off('y'), on('b', 1, 0.1)]).map(s => s.id)).toEqual(['a', 'b', 'c', 'x', 'y'])
  })
})

describe('stations follow line edits (#68)', () => {
  const base = () => withStations(lineOf(A, B, C), [on('m0', 0, 0.5), on('m1', 1, 0.5), { id: 'off', name: 'off', coordinate: [127.1, 37.6] }])

  it('keeps the same segment and t when an anchor moves', () => {
    const moved = moveAnchor(base(), 1, [127.01, 37.51])
    expect(moved.stations.map(s => s.along)).toEqual([{ segment: 0, t: 0.5 }, { segment: 1, t: 0.5 }, undefined])
    near(moved.stations[0].coordinate, [(A[0] + 127.01) / 2, (A[1] + 37.51) / 2])
    expect(moved.stations[2].coordinate).toEqual([127.1, 37.6])
  })

  it('follows curve toggles, curve handles and road paths', () => {
    const curved = setSegmentCurved(base(), 0, true)
    const bent = moveCurveHandle(curved, 0, [127.005, 37.504])
    expect(bent.stations[0].along).toEqual({ segment: 0, t: 0.5 })
    onSegment(bent, bent.stations[0])
    expect(planarDistance(bent.stations[0].coordinate, base().stations[0].coordinate)).toBeGreaterThan(100)
    const road = applyRoadPath(bent, 1, [B, [127.015, 37.51], C])
    expect(road.stations[1].along).toEqual({ segment: 1, t: 0.5 })
    onSegment(road, road.stations[1])
  })

  it('redistributes the two merged segments by length when an interior anchor is removed', () => {
    const route = withStations(lineOf(A, B, C, D), [on('a', 0, 0.5), on('b', 1, 0.5), on('c', 2, 0.5)])
    const [l0, l1] = routeSegments(route).map(polylineLength)
    const removed = removeAnchor(route, 1)
    expect(removed.stations.map(s => s.along!.segment)).toEqual([0, 0, 1])
    expect(removed.stations[0].along!.t).toBeCloseTo(0.5 * l0 / (l0 + l1), 12)
    expect(removed.stations[1].along!.t).toBeCloseTo((l0 + 0.5 * l1) / (l0 + l1), 12)
    expect(removed.stations[2].along!.t).toBe(0.5)
    for (const station of removed.stations) onSegment(removed, station)
  })

  it('sends stations on the removed end segment off the line, keeping their last coordinate', () => {
    const route = withStations(lineOf(A, B, C, D), [on('a', 0, 0.5), on('b', 1, 0.5), on('c', 2, 0.5)])
    const first = removeAnchor(route, 0)
    expect(ids(first)).toEqual(['b', 'c', 'a'])
    expect(first.stations.map(s => s.along)).toEqual([{ segment: 0, t: 0.5 }, { segment: 1, t: 0.5 }, undefined])
    expect(first.stations[2].coordinate).toEqual(route.stations[0].coordinate)
    const last = removeAnchor(route, 3)
    expect(ids(last)).toEqual(['a', 'b', 'c'])
    expect(last.stations.map(s => s.along)).toEqual([{ segment: 0, t: 0.5 }, { segment: 1, t: 0.5 }, undefined])
    expect(last.stations[2].coordinate).toEqual(route.stations[2].coordinate)
  })

  it('makes every station off-line when one anchor or none remains', () => {
    const route = withStations(lineOf(A, B), [on('a', 0, 0.3)])
    const one = removeAnchor(route, 1)
    expect(one.stations).toEqual([{ id: 'a', name: 'a', coordinate: route.stations[0].coordinate }])
    expect(removeAnchor(one, 0).stations[0].along).toBeUndefined()
  })

  it('shifts segment numbers and prepends null control and path when extending from the start', () => {
    const road: Coordinate[] = [A, [127.005, 37.502], B]
    const route = withStations(applyRoadPath(setSegmentCurved(lineOf(A, B, C), 1, true), 0, road), [on('a', 0, 0.5), on('b', 1, 0.25)])
    const before = route.stations.map(s => s.coordinate)
    const extended = prependAnchor(route, [126.99, 37.5])
    expect(extended.alignment!.controls[0]).toBeNull()
    expect(extended.alignment!.controls[2]).not.toBeNull()
    expect(extended.alignment!.paths).toEqual([null, road, null])
    expect(extended.stations.map(s => s.along)).toEqual([{ segment: 1, t: 0.5 }, { segment: 2, t: 0.25 }])
    expect(extended.stations.map(s => s.coordinate)).toEqual(before)
  })
})

describe('station tool placement (#68)', () => {
  // 테스트에서는 화면 24px 대신 클릭 지점과 선 위 점의 거리(m)로 판정하는 가짜 isNear 를 쓴다.
  const add = (route: ScenarioRoute, point: Coordinate, id: string, snap = 30) => placeStation(route, point, coordinate => planarDistance(point, coordinate) <= snap, { id, name: id })

  it('draws a line by clicking stations when there is no line yet', () => {
    const first = add(empty(), A, 'a')
    expect(first.placement).toBe('started')
    expect(first.route.alignment!.anchors).toEqual([A])
    expect(first.route.stations).toEqual([{ id: 'a', name: 'a', coordinate: A }])
    const second = add(first.route, B, 'b')
    expect(second.placement).toBe('extended-end')
    expect(second.route.alignment!.anchors).toEqual([A, B])
    expect(second.route.stations).toEqual([{ id: 'a', name: 'a', coordinate: A, along: { segment: 0, t: 0 } }, { id: 'b', name: 'b', coordinate: B, along: { segment: 0, t: 1 } }])
    const third = add(second.route, C, 'c')
    expect(third.placement).toBe('extended-end')
    expect(third.route.alignment!.anchors).toEqual([A, B, C])
    expect(third.route.stations.map(s => s.along)).toEqual([{ segment: 0, t: 0 }, { segment: 0, t: 1 }, { segment: 1, t: 1 }])
  })

  it('attaches a station on the sole anchor even when the second anchor comes from extending at the start', () => {
    const first = add(empty(), B, 'b')
    const extended = prependAnchor(first.route, A)
    expect(extended.stations[0].along).toEqual({ segment: 0, t: 1 })
    expect(extended.stations[0].coordinate).toEqual(B)
  })

  it('snaps to the nearest point on the line within the snap distance and sorts by position', () => {
    const route = add(add(lineOf(A, B, C), A, 'a').route, C, 'c').route
    const placed = add(route, [127.005, 37.5001], 'mid', 30)
    expect(placed.placement).toBe('snapped')
    expect(placed.route.alignment).toEqual(route.alignment)
    expect(ids(placed.route)).toEqual(['a', 'mid', 'c'])
    const mid = placed.route.stations[1]
    expect(mid.along!.segment).toBe(0)
    expect(mid.along!.t).toBeCloseTo(0.5, 6)
    near(mid.coordinate, [127.005, 37.5])
  })

  it('extends the nearer end when the click is outside the snap distance', () => {
    const route = withStations(lineOf(A, B), [on('x', 0, 0.5)])
    const end = add(route, [127.02, 37.5], 'e', 30)
    expect(end.placement).toBe('extended-end')
    expect(end.route.alignment!.anchors).toEqual([A, B, [127.02, 37.5]])
    expect(ids(end.route)).toEqual(['x', 'e'])
    const start = add(route, [126.99, 37.5], 's', 30)
    expect(start.placement).toBe('extended-start')
    expect(start.route.alignment!.anchors).toEqual([[126.99, 37.5], A, B])
    expect(start.route.stations.map(s => [s.id, s.along])).toEqual([['s', { segment: 0, t: 0 }], ['x', { segment: 1, t: 0.5 }]])
    // 같은 클릭이라도 허용 거리가 넓으면(축소된 지도) 선 위에 붙는다.
    expect(add(route, [127.004, 37.5005], 'n', 30).placement).toBe('extended-start')
    expect(add(route, [127.004, 37.5005], 'n', 100).placement).toBe('snapped')
  })

  it('drags line stations along the line and off-line stations freely', () => {
    const route = withStations(lineOf(A, B), [on('a', 0, 0.2), on('b', 0, 0.6), { id: 'off', name: 'off', coordinate: C }])
    const dragged = moveStation(route, 0, [127.008, 37.51])
    // 선 밖으로 끌어도 선 위 가장 가까운 점(t=0.8)에 놓이고, 순서가 바뀐다.
    expect(ids(dragged)).toEqual(['b', 'a', 'off'])
    expect(dragged.stations[1].along!.t).toBeCloseTo(0.8, 6)
    near(dragged.stations[1].coordinate, [127.008, 37.5])
    const free = moveStation(route, 2, [127.05, 37.55])
    expect(free.stations[2]).toEqual({ id: 'off', name: 'off', coordinate: [127.05, 37.55] })
  })

  it('attaches an off-line station to the nearest point, and refuses without a line', () => {
    const route = withStations(lineOf(A, B), [{ id: 'off', name: 'off', coordinate: [127.004, 37.502], connectsToStationId: 'x' }])
    const attached = attachStation(route, 0)
    expect(attached.stations[0]).toMatchObject({ id: 'off', connectsToStationId: 'x', along: { segment: 0 } })
    expect(attached.stations[0].along!.t).toBeCloseTo(0.4, 6)
    expect(() => attachStation({ ...empty(), stations: [{ id: 'z', name: 'z', coordinate: A }] }, 0)).toThrow('붙일 선이 없습니다')
  })

  it('keeps the selected station by id after reordering', () => {
    const before = withStations(lineOf(A, B), [on('a', 0, 0.2), on('b', 0, 0.6)])
    const after = moveStation(before, 0, [127.008, 37.5])
    expect(remapStationSelection({ kind: 'station', index: 0 }, before, after)).toEqual({ kind: 'station', index: 1 })
    expect(remapStationSelection({ kind: 'vertex', index: 0 }, before, after)).toEqual({ kind: 'vertex', index: 0 })
    expect(remapStationSelection({ kind: 'station', index: 0 }, before, { ...after, stations: [] })).toBeNull()
  })
})

describe('scenario file along compatibility (#68)', () => {
  const file = (route: ScenarioRoute) => JSON.parse(JSON.stringify({ schemaVersion: 1, id: 's', name: '시험', updatedAt: '2026-10-03T00:00:00.000Z', dataVersion: '2026-09-29', routes: [route] }))
  const valid = () => {
    let route = add3()
    route = withStations(route, [...route.stations, { id: 'off', name: 'off', coordinate: [127.1, 37.6] }])
    return route
  }
  const add3 = () => placeStation(placeStation(placeStation(empty(), A, () => false, { id: 'a', name: 'a' }).route, B, () => false, { id: 'b', name: 'b' }).route, [127.005, 37.5], () => true, { id: 'm', name: 'm' }).route

  it('reads legacy files without along unchanged and adds no fields', () => {
    const legacy = { schemaVersion: 1, id: 's', name: '시험', updatedAt: '2026-10-03T00:00:00.000Z', dataVersion: 'x', routes: [{ id: 'r', name: 'r', geometry: { type: 'LineString', coordinates: [A, B] }, stations: [{ id: 'a', name: 'a', coordinate: [127.004, 37.6] }] }] }
    const parsed = parseScenario(structuredClone(legacy))
    expect(parsed).toEqual({ ...legacy, schemaVersion: 2 })
    expect('along' in parsed.routes[0].stations[0]).toBe(false)
  })

  it('round-trips a file with along and preserves station order and fields', () => {
    const data = file(valid())
    expect(parseScenario(structuredClone(data))).toEqual({ ...data, schemaVersion: 2 })
    expect(data.routes[0].stations.map((s: ScenarioStation) => s.id)).toEqual(['a', 'm', 'b', 'off'])
  })

  it('accepts along on a legacy geometry without alignment', () => {
    const route: ScenarioRoute = { id: 'r', name: 'r', geometry: { type: 'LineString', coordinates: [A, B] }, stations: [] }
    const data = file(withStations(route, [on('a', 0, 0.5)]))
    expect(parseScenario(data).routes[0].stations[0].along).toEqual({ segment: 0, t: 0.5 })
  })

  it('rejects out-of-range or malformed along', () => {
    const cases: unknown[] = [{ segment: 2, t: 0.5 }, { segment: -1, t: 0 }, { segment: 0.5, t: 0 }, { segment: 0, t: 1.2 }, { segment: 0, t: -0.1 }, { segment: 0, t: '0.5' }, { segment: 0 }, { segment: 0, t: 0, extra: 1 }, [0, 0], null]
    for (const along of cases) {
      const data = file(valid())
      data.routes[0].stations[0].along = along
      expect(() => parseScenario(data), JSON.stringify(along)).toThrow()
    }
  })

  it('rejects along on a route without any segment', () => {
    const data = file({ ...empty(), geometry: { type: 'LineString', coordinates: [A] }, stations: [{ id: 'a', name: 'a', coordinate: A, along: { segment: 0, t: 0 } }] })
    expect(() => parseScenario(data)).toThrow('구간 범위')
  })

  it('rejects coordinates that differ from along by more than about 1m without silent correction', () => {
    const data = file(valid())
    const station = data.routes[0].stations[1]
    station.coordinate = [station.coordinate[0], station.coordinate[1] + 2 / 111195]
    expect(() => parseScenario(data)).toThrow('일치하지 않습니다')
    const close = file(valid())
    close.routes[0].stations[1].coordinate[1] += 0.5 / 111195
    expect(parseScenario(structuredClone(close)).routes[0].stations[1].coordinate).toEqual(close.routes[0].stations[1].coordinate)
  })
})

/** 성능 개선 전 pointAtRatio(변 길이를 매번 다시 잼). 좌표가 비트 단위로 같은지 비교하는 기준이다. */
function referencePointAtRatio(points: Coordinate[], t: number): Coordinate {
  const first = points[0], last = points[points.length - 1]
  if (t <= 0) return [first[0], first[1]]
  if (t >= 1) return [last[0], last[1]]
  const total = polylineLength(points)
  if (total === 0) return [first[0], first[1]]
  let remaining = t * total
  for (let i = 1; i < points.length; i++) {
    const length = planarDistance(points[i - 1], points[i])
    if (remaining <= length && length > 0) { const f = remaining / length; return f <= 0 ? [points[i - 1][0], points[i - 1][1]] : f >= 1 ? [points[i][0], points[i][1]] : [points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f, points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f] }
    remaining -= length
  }
  return [last[0], last[1]]
}
const sameBits = (a: Coordinate, b: Coordinate) => Object.is(a[0], b[0]) && Object.is(a[1], b[1])

describe('cached segment measurement keeps coordinates bit-identical (#68 P2-1)', () => {
  const longRoad = (): Coordinate[] => [A, ...Array.from({ length: 1988 }, (_, i) => [127 + (i + 1) * 0.1 / 1989, 37.5 + Math.sin(i / 37) * 0.001] as Coordinate), [127.1, 37.5]]

  it('matches the previous per-station computation for every t on a 1,990-point road path', () => {
    let route = lineOf(A, [127.1, 37.5], [127.11, 37.5])
    route = applyRoadPath(route, 0, longRoad())
    const ts = [...Array.from({ length: 500 }, (_, i) => i / 499), 1e-12, 0.5 + 1e-15, 1 - 1e-12, Math.PI / 4]
    const synced = withStations(route, ts.map((t, i) => on(`s${i}`, 0, t)))
    const segment = routeSegments(route)[0]
    const mismatches = synced.stations.filter(station => !sameBits(station.coordinate, referencePointAtRatio(segment, station.along!.t)))
    expect(mismatches).toEqual([])
    for (const t of ts) expect(sameBits(pointAtRatio(segment, t), referencePointAtRatio(segment, t))).toBe(true)
  })

  it('keeps moveStation and moveAnchor results bit-identical to the reference', () => {
    let route = applyRoadPath(lineOf(A, [127.1, 37.5], [127.11, 37.5]), 0, longRoad())
    route = withStations(route, [on('a', 0, 0.3), on('b', 1, 0.4)])
    const moved = moveStation(route, 0, [127.0421, 37.5007])
    const segments = routeSegments(moved)
    expect(sameBits(moved.stations[0].coordinate, referencePointAtRatio(segments[0], moved.stations[0].along!.t))).toBe(true)
    const anchorMoved = moveAnchor(route, 2, [127.12, 37.502])
    const after = routeSegments(anchorMoved)
    for (const station of anchorMoved.stations) expect(sameBits(station.coordinate, referencePointAtRatio(after[station.along!.segment], station.along!.t))).toBe(true)
  })
})

describe('more follow and file cases (#68 P2-2)', () => {
  const road: Coordinate[] = [B, [127.013, 37.508], [127.018, 37.507], C]
  const curvedAndRoad = () => {
    let route = moveCurveHandle(setSegmentCurved(lineOf(A, B, C, D), 0, true), 0, [127.005, 37.504])
    route = applyRoadPath(route, 1, road)
    return withStations(route, [on('c', 0, 0.5), on('r', 1, 0.25), on('r2', 1, 0.75), on('s', 2, 0.5)])
  }

  it('redistributes stations by the curve and road lengths when the anchor between them is removed', () => {
    const route = curvedAndRoad()
    const [curveLength, roadLength] = routeSegments(route).map(polylineLength)
    // 곡선과 도로 경로 길이는 직선보다 길다(직선 길이로 재배치하면 안 된다는 확인).
    expect(curveLength).toBeGreaterThan(planarDistance(A, B))
    expect(roadLength).toBeGreaterThan(planarDistance(B, C))
    const removed = removeAnchor(route, 1)
    expect(removed.alignment!.controls).toEqual([null, null])
    expect(removed.alignment!.paths).toBeUndefined()
    const total = curveLength + roadLength
    expect(removed.stations.map(s => s.id)).toEqual(['c', 'r', 'r2', 's'])
    expect(removed.stations[0].along).toEqual({ segment: 0, t: 0.5 * curveLength / total })
    expect(removed.stations[1].along).toEqual({ segment: 0, t: (curveLength + 0.25 * roadLength) / total })
    expect(removed.stations[2].along).toEqual({ segment: 0, t: (curveLength + 0.75 * roadLength) / total })
    expect(removed.stations[3].along).toEqual({ segment: 1, t: 0.5 })
    for (const station of removed.stations) onSegment(removed, station)
  })

  it('round-trips stations on Bezier and road path segments through JSON', () => {
    const route = curvedAndRoad()
    const data = JSON.parse(JSON.stringify({ schemaVersion: 1, id: 's', name: '시험', updatedAt: '2026-10-03T00:00:00.000Z', dataVersion: 'x', routes: [route] }))
    const parsed = parseScenario(structuredClone(data))
    expect(parsed).toEqual({ ...data, schemaVersion: 2 })
    expect(parsed.routes[0].stations).toEqual(route.stations)
    expect(parsed.routes[0].alignment!.paths).toEqual([null, road, null])
  })

  it('judges nearness at the projected line point and refuses to add when it cannot be judged', () => {
    const route = withStations(lineOf(A, B), [])
    const asked: Coordinate[] = []
    const placed = placeStation(route, [127.005, 37.6], coordinate => { asked.push(coordinate); return true }, { id: 'x', name: 'x' }, () => false)
    expect(asked).toHaveLength(1)
    near(asked[0], [127.005, 37.5])
    expect(placed.route.stations[0].coordinate).toEqual(asked[0])
    expect(() => placeStation(route, [127.005, 37.6], () => null, { id: 'x', name: 'x' })).toThrow(UNMEASURABLE_MESSAGE)
    // 선이 없으면 판정하지 않는다. 앵커가 1개이고 앵커 스냅 밖이면 선을 늘린다.
    const unused = () => { throw Error('호출되면 안 됨') }
    const first = placeStation(empty(), A, unused, { id: 'y', name: 'y' })
    expect(first.placement).toBe('started')
    expect(placeStation(first.route, B, unused, { id: 'z', name: 'z' }, () => false).placement).toBe('extended-end')
  })
})
