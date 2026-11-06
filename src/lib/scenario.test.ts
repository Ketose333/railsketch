import { expect, it } from 'vitest'
import { BRANCH_JUNCTION_EDIT_MESSAGE, branchJunctionError, createEmptyRoute, parseScenario, routeColor, scenarioHasBranches } from './scenario'
import type { Scenario } from '../types'

const make = (): Scenario => ({ schemaVersion: 2, id: 's1', name: '시험', updatedAt: '2026-09-29T00:00:00.000Z', dataVersion: '2026-09-29', routes: [{ id: 'r1', name: '가상 1호선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37.01]] }, stations: [{ id: 'a', name: 'A', coordinate: [127, 37] }, { id: 'b', name: 'B', coordinate: [127.01, 37.01], connectsToStationId: 'x' }] }] })

it('round-trips a valid scenario', () => {
  const data = make()
  expect(parseScenario(structuredClone(data))).toEqual(data)
})

it('rejects out-of-range coordinates', () => {
  const data = make(); data.routes[0].geometry.coordinates[0] = [200, 37]
  expect(() => parseScenario(data)).toThrow()
  const st = make(); st.routes[0].stations[0].coordinate = [127, 91]
  expect(() => parseScenario(st)).toThrow()
})

it('rejects too many points or stations', () => {
  const pts = make(); pts.routes[0].geometry.coordinates = Array.from({ length: 2001 }, () => [127, 37])
  expect(() => parseScenario(pts)).toThrow()
  const sts = make(); sts.routes[0].stations = Array.from({ length: 501 }, (_, i) => ({ id: `s${i}`, name: 'S', coordinate: [127, 37] }))
  expect(() => parseScenario(sts)).toThrow()
})

it('requires one to fifty routes', () => {
  const none = make(); none.routes = []
  expect(() => parseScenario(none)).toThrow()
  const two = make(); two.routes = [two.routes[0], { ...two.routes[0], id: 'r2' }]
  expect(parseScenario(two).routes).toHaveLength(2)
  two.routes = Array.from({ length: 51 }, (_, i) => ({ ...two.routes[0], id: `r${i}` }))
  expect(() => parseScenario(two)).toThrow()
})

it('rejects duplicate station ids, empty or overlong ids', () => {
  const dup = make(); dup.routes[0].stations[1].id = 'a'
  expect(() => parseScenario(dup)).toThrow('중복')
  const empty = make(); empty.routes[0].id = ''
  expect(() => parseScenario(empty)).toThrow()
  const long = make(); long.routes[0].stations[0].id = 'x'.repeat(129)
  expect(() => parseScenario(long)).toThrow()
  const link = make(); link.routes[0].stations[1].connectsToStationId = ''
  expect(() => parseScenario(link)).toThrow()
})

it('rejects an unparseable updatedAt', () => {
  const data = make(); data.updatedAt = 'not-a-date'
  expect(() => parseScenario(data)).toThrow()
})

it('creates an empty uniquely named route with a distinct visible color', () => {
  const first = make().routes[0]
  const created = createEmptyRoute([first])
  expect(created.name).toBe('가상 2호선')
  expect(created.geometry.coordinates).toEqual([])
  expect(created.stations).toEqual([])
  expect(routeColor(created)).not.toBe(routeColor(first))
  expect(createEmptyRoute([first, { ...first, name: '가상 2호선', id: 'r2' }]).name).toBe('가상 3호선')

  const routes = [first]
  while (routes.length < 50) routes.push(createEmptyRoute(routes))
  expect(new Set(routes.map(routeColor)).size).toBe(50)
})

it('strips unknown fields', () => {
  const data = make() as Record<string, any>
  data.evil = 1; data.routes[0].extra = 2; data.routes[0].stations[0].junk = 3
  const result = parseScenario(data) as Record<string, any>
  expect(result.evil).toBeUndefined()
  expect(result.routes[0].extra).toBeUndefined()
  expect(result.routes[0].stations[0].junk).toBeUndefined()
  expect(result.routes[0].stations[0]).not.toHaveProperty('connectsToStationId')
})

// #99 노선 분기(형식 2). 본선 A–B–C, B에서 긴 분기 B–D–E, D에서 지선 D–F(1호선 구로·병점형 트리).
const on = (id: string, name: string, coordinate: [number, number], segment: number, t: number) => ({ id, name, coordinate, along: { segment, t } })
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

it('round-trips a branched route tree in schema 2 and reads schema 1 files as unbranched schema 2 (#99)', () => {
  const data = branched()
  expect(parseScenario(JSON.parse(JSON.stringify(data)))).toEqual(data)
  expect(JSON.stringify(parseScenario(JSON.parse(JSON.stringify(data))))).toBe(JSON.stringify(data))
  const legacy = { ...make(), schemaVersion: 1 }
  const read = parseScenario(structuredClone(legacy))
  expect(read.schemaVersion).toBe(2)
  expect(read.routes[0]).not.toHaveProperty('branches')
  expect(read).toEqual({ ...legacy, schemaVersion: 2 })
  // 빈 분기 배열은 저장하지 않는다.
  const empty = branched(); empty.routes[0].branches = []
  expect(parseScenario(empty).routes[0]).not.toHaveProperty('branches')
})

it('rejects invalid branch trees with explicit messages (#99)', () => {
  const cases: [string, (s: Scenario) => void, RegExp][] = [
    ['branches in schema 1', s => { (s as { schemaVersion: number }).schemaVersion = 1 }, /형식 2에서만/],
    ['unknown junction', s => { s.routes[0].branches![0].fromStationId = 'zz' }, /선 위 역에서 시작/],
    ['off-line junction', s => { delete s.routes[0].stations[1].along }, /선 위 역에서 시작/],
    ['junction from a later branch', s => { s.routes[0].branches!.reverse() }, /선 위 역에서 시작/],
    ['first point away from the junction', s => { s.routes[0].branches![0].geometry.coordinates[0] = [127.011, 37] }, /첫 점이 분기역/],
    ['station id reused across sections', s => { s.routes[0].branches![1].stations[0].id = 'a' }, /중복된 역 ID/],
    ['duplicate branch id', s => { s.routes[0].branches![1].id = 'long' }, /중복된 분기 ID/],
    ['too many branches', s => { s.routes[0].branches = Array.from({ length: 9 }, (_, k) => ({ ...structuredClone(s.routes[0].branches![1]), id: `x${k}`, fromStationId: 'b', geometry: { type: 'LineString', coordinates: [[127.01, 37], [127.02, 37.01]] }, stations: [] })) }, /8개까지/],
    ['virtual interchange on a branch station', s => { s.routes[0].branches![0].stations[0].interchangeId = 'g' }, /환승 연결할 수 없습니다/],
    ['branch along mismatch', s => { s.routes[0].branches![0].stations[0].along = { segment: 0, t: 0.5 } }, /선 위 위치와 역 좌표/],
    ['single-point branch', s => { s.routes[0].branches![1].geometry.coordinates = [[127.01, 37.01]] }, /분기 형식/],
  ]
  for (const [label, mutate, message] of cases) {
    const s = branched(); mutate(s)
    expect(() => parseScenario(JSON.parse(JSON.stringify(s))), label).toThrow(message)
  }
})

it('counts branch points toward the per-route alignment limit (#99)', () => {
  const s = branched()
  const many = Array.from({ length: 1995 }, (_, k): [number, number] => [127.02 + k * 1e-5, 37.01])
  s.routes[0].branches![1].geometry.coordinates = [[127.01, 37.01], ...many]
  s.routes[0].branches![1].stations = []
  expect(() => parseScenario(JSON.parse(JSON.stringify(s)))).toThrow(/분기를 합친 노선 하나의 선형 점/)
})

it('refuses trunk edits that would cut a branch off its junction, so saves never fail later (#108 review P1)', () => {
  expect(branchJunctionError(branched())).toBeNull()
  expect(scenarioHasBranches(branched())).toBe(true)
  expect(scenarioHasBranches(make())).toBe(false)
  const removed = branched(); removed.routes[0].stations.splice(1, 1)
  const moved = branched(); moved.routes[0].stations[1].coordinate = [127.0105, 37]
  const offLine = branched(); delete offLine.routes[0].stations[1].along
  const nested = branched(); nested.routes[0].branches![0].stations.splice(0, 1)
  for (const broken of [removed, moved, offLine, nested]) {
    expect(branchJunctionError(broken)).toBe(BRANCH_JUNCTION_EDIT_MESSAGE)
    // 가드가 막는 상태는 실제로 저장 검증도 거부하는 상태다.
    expect(() => parseScenario(JSON.parse(JSON.stringify(broken)))).toThrow()
  }
  // 분기와 무관한 본선 역 편집(끝 역 삭제)은 허용된다.
  const unrelated = branched(); unrelated.routes[0].stations.splice(0, 1)
  expect(branchJunctionError(unrelated)).toBeNull()
})
