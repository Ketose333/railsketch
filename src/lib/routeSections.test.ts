import { expect, it } from 'vitest'
import { appendAnchor, insertAnchor, moveAnchor, removeAnchor, setSegmentShape, translateRoute } from './alignment'
import { addBranch, BRANCH_JUNCTION_MESSAGE, BRANCH_POINTS_MESSAGE, BRANCH_START_MESSAGE, branchSubtree, persistSection, removeBranch, renameBranch, sectionBranchId, sectionView, settleBranches, TRUNK_SECTION_ID } from './routeSections'
import { parseScenario } from './scenario'
import { moveStation } from './stationEditing'
import type { Scenario, ScenarioRoute } from '../types'

const on = (id: string, name: string, coordinate: [number, number], segment: number, t: number) => ({ id, name, coordinate, along: { segment, t } })
/** 1호선 구로·병점형 시료: 본선 A-B-C, B에서 긴 분기(경인선) D-E, D에서 지선 F. */
const branched = (): Scenario => ({
  schemaVersion: 2, id: 'b1', name: '분기', updatedAt: '2026-11-07T00:00:00.000Z', dataVersion: 'x',
  routes: [{
    id: 'r', name: '가상 1호선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37], [127.02, 37]] },
    stations: [on('a', 'A', [127, 37], 0, 0), on('b', 'B', [127.01, 37], 1, 0), on('c', 'C', [127.02, 37], 1, 1)],
    branches: [
      { id: 'long', name: '경인선', fromStationId: 'b', geometry: { type: 'LineString', coordinates: [[127.01, 37], [127.01, 37.01], [127.01, 37.02]] }, stations: [on('d', 'D', [127.01, 37.01], 0, 1), on('e', 'E', [127.01, 37.02], 1, 1)] },
      { id: 'spur', fromStationId: 'd', geometry: { type: 'LineString', coordinates: [[127.01, 37.01], [127.02, 37.01]] }, stations: [on('f', 'F', [127.02, 37.01], 0, 1)] },
    ],
  }],
})
const roundTrip = (scenario: Scenario) => parseScenario(JSON.parse(JSON.stringify(scenario)))
/** App.editScenario 와 같은 순서: 뷰에서 편집 → 저장 형태로 되돌림 → 분기 트리 맞춤. */
function edit(source: Scenario, branchId: string | null, fn: (route: ScenarioRoute) => ScenarioRoute): Scenario {
  const view = sectionView(source, branchId)
  const next = { ...view, routes: [fn(structuredClone(view.routes[0])), ...view.routes.slice(1)] }
  return settleBranches(persistSection(view), persistSection(next))
}

it('builds a cached section view for a branch and restores the stored tree exactly (#99 stage 2)', () => {
  const source = branched()
  expect(sectionView(source, null)).toBe(source)
  expect(sectionView(source, 'missing')).toBe(source)
  const view = sectionView(source, 'long')
  expect(sectionView(source, 'long')).toBe(view)
  expect(sectionBranchId(view)).toBe('long')
  expect(sectionBranchId(source)).toBeNull()
  expect(view.routes[0].stations.map(station => station.id)).toEqual(['d', 'e'])
  expect(view.routes[0].branches!.map(branch => branch.id)).toEqual([TRUNK_SECTION_ID, 'spur'])
  expect(persistSection(view)).toBe(source)
  // 뷰를 복사해 고친 결과도 키 순서·값까지 원래 트리로 돌아온다.
  const restored = persistSection(structuredClone(view))
  expect(JSON.stringify(restored)).toBe(JSON.stringify(source))
})

it('edits branch geometry and stations through the view and keeps the file loadable (#99 stage 2)', () => {
  const extended = edit(branched(), 'long', route => appendAnchor(route, [127.01, 37.03]))
  expect(extended.routes[0].branches![0].geometry.coordinates).toHaveLength(4)
  expect(extended.routes[0].geometry).toEqual(branched().routes[0].geometry)
  expect(roundTrip(extended)).toEqual(extended)
  for (const fn of [
    (route: ScenarioRoute) => insertAnchor(route, 0, [127.011, 37.005]),
    (route: ScenarioRoute) => setSegmentShape(route, 1, 'curve'),
    (route: ScenarioRoute) => removeAnchor(route, 2),
    (route: ScenarioRoute) => moveStation(route, 1, [127.0101, 37.015]),
  ]) {
    const next = edit(branched(), 'long', fn)
    expect(next.routes[0].branches![0].geometry.coordinates[0]).toEqual([127.01, 37])
    expect(() => roundTrip(next)).not.toThrow()
  }
})

it('moves branch starts with their junction station, including nested branches (#99 stage 2)', () => {
  const moved = edit(branched(), null, route => moveStation(route, 1, [127.005, 37.0001]))
  const junction = moved.routes[0].stations.find(station => station.id === 'b')!
  expect(junction.coordinate[0]).toBeCloseTo(127.005, 6)
  expect(moved.routes[0].branches![0].geometry.coordinates[0]).toEqual(junction.coordinate)
  expect(roundTrip(moved)).toEqual(moved)
  // 경인선의 D(분기역)를 옮기면 지선 F 의 시작점도 따라온다.
  const nested = edit(branched(), 'long', route => moveStation(route, 0, [127.0101, 37.005]))
  const d = nested.routes[0].branches![0].stations.find(station => station.id === 'd')!
  expect(nested.routes[0].branches![1].geometry.coordinates[0]).toEqual(d.coordinate)
  expect(() => roundTrip(nested)).not.toThrow()
  // 본선 전체 이동과 앵커 편집(removeAnchor 등) 뒤에도 저장 검증을 통과한다(#108 리뷰 P3).
  for (const fn of [
    (route: ScenarioRoute) => translateRoute(route, [0.001, 0.001]),
    (route: ScenarioRoute) => moveAnchor(route, 1, [127.01, 37.002]),
    (route: ScenarioRoute) => removeAnchor(route, 0),
    (route: ScenarioRoute) => insertAnchor(route, 1, [127.015, 37.001]),
  ]) expect(() => roundTrip(edit(branched(), null, fn))).not.toThrow()
})

it('refuses edits that would break the branch tree, with the reason (#99 stage 2)', () => {
  const cases: [string | null, (route: ScenarioRoute) => ScenarioRoute, string][] = [
    [null, route => ({ ...route, stations: route.stations.filter(station => station.id !== 'b') }), BRANCH_JUNCTION_MESSAGE],
    [null, route => ({ ...route, stations: route.stations.map(station => station.id === 'b' ? { id: 'b', name: 'B', coordinate: [127.01, 37.001] } : station) }), BRANCH_JUNCTION_MESSAGE],
    ['long', route => ({ ...route, stations: route.stations.filter(station => station.id !== 'd') }), BRANCH_JUNCTION_MESSAGE],
    ['long', route => moveAnchor(route, 0, [127.009, 37]), BRANCH_START_MESSAGE],
    ['long', route => removeAnchor(route, 0), BRANCH_START_MESSAGE],
    ['long', route => translateRoute(route, [0.001, 0]), BRANCH_START_MESSAGE],
    ['spur', route => removeAnchor(route, 1), BRANCH_POINTS_MESSAGE],
  ]
  for (const [branchId, fn, message] of cases) expect(() => edit(branched(), branchId, fn)).toThrow(message)
  // 분기와 무관한 본선 편집(끝 역 삭제)은 허용된다.
  expect(() => edit(branched(), null, route => ({ ...route, stations: route.stations.filter(station => station.id !== 'a') }))).not.toThrow()
})

it('counts every section toward the per-route station and point limits while editing (#99 stage 2)', () => {
  const source = branched()
  source.routes[0].branches![0].geometry.coordinates.push(...Array.from({ length: 1992 }, (_, k): [number, number] => [127.01, 37.02 + (k + 1) * 1e-5]))
  // 본선3 + 경인선1995 + 지선2 = 2000점(상한). 지선에 한 점을 더하면 거부한다.
  expect(() => edit(source, 'spur', route => appendAnchor(route, [127.03, 37.01]))).toThrow(/선형 점은 2000개/)
})

it('adds branches from on-line stations of any section and names them after the junction (#99 stage 2)', () => {
  const route = branched().routes[0]
  const first = addBranch(route, 'e', [127.02, 37.02], 'x1')
  expect(first.branch).toEqual({ id: 'x1', name: 'E 분기', fromStationId: 'e', geometry: { type: 'LineString', coordinates: [[127.01, 37.02], [127.02, 37.02]] }, stations: [] })
  expect(first.route.branches!.map(branch => branch.id)).toEqual(['long', 'spur', 'x1'])
  expect(addBranch(first.route, 'e', [127.0, 37.03], 'x2').branch.name).toBe('E 분기 2')
  const scenario = { ...branched(), routes: [first.route] }
  expect(roundTrip(scenario)).toEqual(scenario)
  const offLine = structuredClone(route); delete offLine.stations[0].along
  expect(() => addBranch(offLine, 'a', [127, 36.99], 'x')).toThrow(/선 위 정차역/)
  expect(() => addBranch(route, 'b', [127.01, 37], 'x')).toThrow(/조금 떨어진/)
  const full = { ...route, branches: Array.from({ length: 8 }, (_, k) => ({ ...route.branches![1], id: `s${k}` })) }
  expect(() => addBranch(full, 'b', [127.01, 36.99], 'x')).toThrow(/8개까지/)
})

it('removes a branch together with its sub-branches and keeps names in file key order (#99 stage 2)', () => {
  const route = branched().routes[0]
  expect([...branchSubtree(route, 'long')]).toEqual(['long', 'spur'])
  expect([...branchSubtree(route, 'spur')]).toEqual(['spur'])
  const trunkOnly = removeBranch(route, 'long')
  expect(trunkOnly).not.toHaveProperty('branches')
  expect(Object.keys(trunkOnly)).toEqual(['id', 'name', 'geometry', 'stations'])
  expect(removeBranch(route, 'spur').branches!.map(branch => branch.id)).toEqual(['long'])
  const renamed = renameBranch(route, 'spur', '서동탄 지선')
  expect(Object.keys(renamed.branches![1])).toEqual(['id', 'name', 'fromStationId', 'geometry', 'stations'])
  expect(renameBranch(route, 'long', '').branches![0]).not.toHaveProperty('name')
  const scenario = { ...branched(), routes: [renamed] }
  expect(roundTrip(scenario)).toEqual(scenario)
})

it('keeps default and edited branch names within the 100-character file limit (#111 review P2)', () => {
  const route = structuredClone(branched().routes[0])
  route.stations[1].name = '가'.repeat(100)
  const first = addBranch(route, 'b', [127.01, 36.99], 'x1')
  const second = addBranch(first.route, 'b', [127.02, 36.99], 'x2')
  for (const name of [first.branch.name!, second.branch.name!]) expect(name.length).toBeLessThanOrEqual(100)
  expect(second.branch.name).toMatch(/ 분기 2$/)
  expect(() => roundTrip({ ...branched(), routes: [second.route] })).not.toThrow()
  expect(renameBranch(route, 'long', '  경인선  ').branches![0].name).toBe('경인선')
  expect(renameBranch(route, 'long', '   ').branches![0]).not.toHaveProperty('name')
})
