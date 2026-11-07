import { describe, expect, it } from 'vitest'
import { applyRoadPath, routeAlignment } from './alignment'
import { applyRoadCurves, convertSectionRoadPaths, DEFAULT_MIN_CURVE_RADIUS, fitCurvesToGuide, isBelowMinRadius, roadCurveMessage, segmentMinRadius } from './roadCurve'
import { convertScenarioRoadPaths, roadPathConversionMessage } from './legacyRoadPaths'
import { parseScenario } from './scenario'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'

const M = 6371000 * Math.PI / 180
const LAT = 37.5
/** 평면 m 좌표 → 경위도(서울 위도 근처). */
const at = (x: number, y: number): Coordinate => [127 + x / (M * Math.cos(LAT * Math.PI / 180)), LAT + y / M]
const scenarioOf = (route: ScenarioRoute): Scenario => ({ schemaVersion: 2, id: 's', name: 's', updatedAt: '2026-11-07T00:00:00.000Z', dataVersion: 'x', routes: [route] })
const roundTrip = (scenario: Scenario) => parseScenario(JSON.parse(JSON.stringify(scenario)))
const route = (coordinates: Coordinate[], stations: ScenarioRoute['stations'] = []): ScenarioRoute => ({ id: 'r', name: '시험선', geometry: { type: 'LineString', coordinates }, stations })
/** 조각을 실제 구간으로 바꿔 각 곡선의 최소 반경을 잰다. */
function radii(result: ScenarioRoute): number[] {
  const alignment = routeAlignment(result)
  return alignment.controls.map((_, i) => segmentMinRadius(alignment, i)?.radius).filter((r): r is number => r !== undefined)
}

describe('fitCurvesToGuide (#114)', () => {
  it('keeps a straight road straight and drops the anchor-to-road connector kinks', () => {
    // 앵커가 도로에서 80m 떨어져 있어도 앵커→투영점 수직 연결선 꺾임을 만들지 않는다.
    const guide = [at(0, 80), at(0, 0), at(500, 0), at(1000, 0), at(1000, 80)]
    const fit = fitCurvesToGuide(guide)
    expect(fit.curves).toBe(0)
    expect(fit.pieces).toEqual([{ end: guide[4], control: null, cubic: null }])
  })

  it('puts a tangent-continuous curve at a road corner that keeps the minimum radius', () => {
    const a = at(0, 0), b = at(1000, 1000)
    const guide = [a, at(0, 1), at(1000, 0), at(1000, 999), b]
    const fit = fitCurvesToGuide(guide)
    expect(fit).toMatchObject({ curves: 1, sCurves: 0, tight: 0 })
    expect(fit.pieces.map(piece => piece.control ? 'curve' : piece.cubic ? 's' : 'straight')).toEqual(['straight', 'curve', 'straight'])
    expect(fit.pieces.at(-1)!.end).toEqual(b)
    const result = applyRoadCurves(route([a, b]), 0, guide).route
    expect(Math.min(...radii(result))).toBeGreaterThanOrEqual(DEFAULT_MIN_CURVE_RADIUS * 0.999)
    // 접선 연속: 곡선 제어점이 앞 직선의 연장선 위에 있다.
    const alignment = routeAlignment(result)
    const [s0, s1, s2] = [alignment.anchors[0], alignment.anchors[1], alignment.controls[1]!]
    expect(Math.abs((s1[0] - s0[0]) * (s2[1] - s1[1]) - (s1[1] - s0[1]) * (s2[0] - s1[0]))).toBeLessThan(1e-12)
    expect(roundTrip(scenarioOf(result))).toBeTruthy()
  })

  it('joins opposite turns without a straight between into one S-curve, only when it keeps the minimum radius (#114 S자 연동)', () => {
    // 30° 꺾었다가 240m 뒤 반대로 꺾는 도로: 두 곡선이 가운데 직선을 다 써서 직선이 남지 않는다.
    const reverse = (angle: number) => {
      const r = angle * Math.PI / 180, dx = 240 * Math.cos(r), dy = 240 * Math.sin(r)
      return [at(0, 0), at(0, 1), at(800, 0), at(800 + dx, dy), at(2000 + dx, dy - 1), at(2000 + dx, dy)]
    }
    const guide = reverse(30)
    const fit = fitCurvesToGuide(guide, 250)
    expect(fit).toMatchObject({ curves: 2, sCurves: 1, tight: 0 })
    expect(fit.pieces.map(piece => piece.cubic ? 'S' : piece.control ? 'C' : 'L').join('')).toBe('LSL')
    const result = applyRoadCurves(route([guide[0], guide.at(-1)!]), 0, guide).route
    expect(Math.min(...radii(result))).toBeGreaterThanOrEqual(249.7)
    expect(roadCurveMessage(fit, 250)).toContain('S자 1개')
    expect(() => roundTrip(scenarioOf(result))).not.toThrow()
    // 더 급한 반대 꺾임도 S자든 두 곡선이든 기준 반경(허용오차 0.5%)을 지킨다.
    for (const angle of [45, 60]) {
      const sharp = reverse(angle)
      const shaped = applyRoadCurves(route([sharp[0], sharp.at(-1)!]), 0, sharp)
      if (!shaped.fit.tight) expect(Math.min(...radii(shaped.route))).toBeGreaterThanOrEqual(250 * 0.995)
    }
  })

  it('cuts a short city corner within 120m instead of following it with a tiny radius', () => {
    // 60m 다리의 직각 교차로: 250m 곡선이 들어갈 수 없으므로 모서리를 잘라 대각선으로 지난다.
    const fit = fitCurvesToGuide([at(0, 0), at(0, 1), at(60, 0), at(60, 59), at(60, 60)], 250)
    expect(fit.tight).toBe(0)
    expect(fit.pieces).toEqual([{ end: at(60, 60), control: null, cubic: null }])
    expect(fit.cut).toBeGreaterThan(20)
    expect(roadCurveMessage(fit, 250)).toMatch(/도로에서 최대 \d+m까지 벗어나도록 모서리를 잘라 냈습니다/)
  })

  it('leaves near U-turns as two straights instead of a cusp and compares radii with a small tolerance (#114 리뷰)', () => {
    const fit = fitCurvesToGuide([at(0, 0), at(0, 1), at(1000, 0), at(0, 20), at(0, 21)], 250)
    expect(fit.curves).toBe(0)
    expect(fit.tight).toBe(1)
    expect(isBelowMinRadius(249.9, 250)).toBe(false)
    expect(isBelowMinRadius(248, 250)).toBe(true)
  })

  it('reports corners that stay too tight for the minimum radius instead of hiding them', () => {
    // 1km 갔다가 거의 되돌아오는 길: 120m 안에서 잘라 낼 수 없다.
    const fit = fitCurvesToGuide([at(0, 0), at(0, 1), at(1000, 0), at(200, 150), at(200, 151)], 250)
    expect(fit.tight).toBe(1)
    expect(roadCurveMessage(fit, 250)).toContain('최소 반경 250m를 지키지 못했습니다')
  })
})

describe('applyRoadCurves and legacy conversion (#114)', () => {
  const stations = (): ScenarioRoute['stations'] => [
    { id: 'a', name: 'A', coordinate: at(0, 0), along: { segment: 0, t: 0 } },
    { id: 'm', name: '중간', coordinate: at(500, 500), along: { segment: 0, t: 0.5 } },
    { id: 'b', name: 'B', coordinate: at(1000, 1000), along: { segment: 0, t: 1 } },
    { id: 'c', name: 'C', coordinate: at(2000, 1000), along: { segment: 1, t: 1 } },
  ]
  const guide = [at(0, 0), at(0, 1), at(1000, 0), at(1000, 999), at(1000, 1000)]

  it('reprojects stations on the replaced segment and shifts later ones, staying loadable', () => {
    const before = route([at(0, 0), at(1000, 1000), at(2000, 1000)], stations())
    const { route: after } = applyRoadCurves(before, 0, guide)
    expect(routeAlignment(after).controls).toHaveLength(4)
    expect(after.stations.map(station => station.id)).toEqual(['a', 'm', 'b', 'c'])
    expect(after.stations.find(station => station.id === 'c')!.along).toEqual({ segment: 3, t: 1 })
    expect(after.stations.find(station => station.id === 'b')!.coordinate).toEqual(at(1000, 1000))
    expect(after.stations.every(station => station.along)).toBe(true)
    expect(roundTrip(scenarioOf(after))).toEqual(scenarioOf(after))
  })

  it('converts saved road reference polylines into curves on open and keeps the file valid', () => {
    const legacy = applyRoadPath(route([at(0, 0), at(1000, 1000), at(2000, 1000)], stations()), 0, guide)
    expect(legacy.alignment!.paths).toBeDefined()
    const { section, converted, failed } = convertSectionRoadPaths(legacy, 250)
    expect([converted, failed]).toEqual([1, 0])
    expect(section.alignment).not.toHaveProperty('paths')
    expect(Math.min(...radii(section))).toBeGreaterThanOrEqual(249.9)
    expect(roundTrip(scenarioOf(section))).toEqual(scenarioOf(section))
    const plain = route([at(0, 0), at(1, 1)])
    expect(convertSectionRoadPaths(plain, 250)).toEqual({ section: plain, converted: 0, failed: 0 })
  })

  it('stores a validated per-route minimum curve radius and fits with it', () => {
    const wide = { ...route([at(0, 0), at(1000, 1000)]), minCurveRadius: 400 }
    expect(Math.min(...radii(applyRoadCurves(wide, 0, guide).route))).toBeGreaterThanOrEqual(399.9)
    expect(roundTrip(scenarioOf(wide)).routes[0].minCurveRadius).toBe(400)
    for (const bad of [50, 9000, Number.NaN, '300']) expect(() => roundTrip(scenarioOf({ ...route([at(0, 0), at(1, 1)]), minCurveRadius: bad as number }))).toThrow(/최소 곡선 반경/)
  })
})

describe('convertScenarioRoadPaths on open (#114 리뷰 P2)', () => {
  const guide = [at(0, 0), at(0, 1), at(1000, 0), at(1000, 999), at(1000, 1000)]
  const legacyRoute = (id: string, stationIds: string[], extra: Partial<ScenarioRoute> = {}): ScenarioRoute => ({ ...applyRoadPath(route([at(0, 0), at(1000, 1000), at(2000, 1000)], [
    { id: stationIds[0], name: 'A', coordinate: at(0, 0), along: { segment: 0, t: 0 } },
    { id: stationIds[1], name: '중간', coordinate: at(500, 500), along: { segment: 0, t: 0.5 } },
    { id: stationIds[2], name: 'B', coordinate: at(1000, 1000), along: { segment: 0, t: 1 } },
  ]), 0, guide), id, ...extra })

  it('converts every route, reports moved stations, and keeps the scenario loadable', () => {
    const scenario: Scenario = { ...scenarioOf(legacyRoute('r1', ['a', 'm', 'b'])), routes: [legacyRoute('r1', ['a', 'm', 'b']), legacyRoute('r2', ['c', 'n', 'd'])] }
    const result = convertScenarioRoadPaths(roundTrip(scenario))
    expect([result.converted, result.failed]).toEqual([2, 0])
    expect(result.scenario.routes.every(item => !item.alignment?.paths)).toBe(true)
    expect(result.movedStations).toBe(2)
    expect(roundTrip(result.scenario)).toEqual(result.scenario)
    expect(roadPathConversionMessage(result)).toMatch(/2구간을 .*역 2개가 새 선 위로 최대 약 \d+m 옮겨졌습니다.*저장하면/)
    expect(roadPathConversionMessage({ converted: 0, failed: 0 })).toBe('')
  })

  it('keeps a route unchanged when converting would move a branch junction station', () => {
    const trunk = legacyRoute('r1', ['a', 'm', 'b'])
    const junction = trunk.stations.find(station => station.id === 'm')!
    const branched: ScenarioRoute = { ...trunk, branches: [{ id: 'br', fromStationId: 'm', geometry: { type: 'LineString', coordinates: [junction.coordinate, at(200, 900)] }, stations: [] }] }
    const scenario = roundTrip(scenarioOf(branched))
    const result = convertScenarioRoadPaths(scenario)
    expect([result.converted, result.failed]).toEqual([0, 1])
    expect(result.scenario).toBe(scenario)
    expect(roadPathConversionMessage(result)).toBe('바꾸지 못한 1구간은 원래 꺾은선으로 두었습니다.')
  })

  it('converts a route whose anchor station is a virtual interchange without moving the partner', () => {
    const one = legacyRoute('r1', ['a', 'm', 'b'])
    const anchor = one.stations.find(station => station.id === 'b')!
    one.stations = one.stations.map(station => station.id === 'b' ? { ...station, interchangeId: 'x' } : station)
    const other: ScenarioRoute = { id: 'r2', name: '환승선', geometry: { type: 'LineString', coordinates: [anchor.coordinate, at(1500, 1800)] }, stations: [{ id: 'p', name: 'B', coordinate: anchor.coordinate, along: { segment: 0, t: 0 }, interchangeId: 'x' }] }
    const result = convertScenarioRoadPaths(roundTrip({ ...scenarioOf(one), routes: [one, other] }))
    expect([result.converted, result.failed]).toEqual([1, 0])
    expect(result.scenario.routes[0].stations.find(station => station.id === 'b')!.coordinate).toEqual(anchor.coordinate)
    expect(result.scenario.routes[1].stations[0].coordinate).toEqual(anchor.coordinate)
    expect(() => roundTrip(result.scenario)).not.toThrow()
  })
})
