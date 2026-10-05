import { expect, it } from 'vitest'
import { createEmptyRoute, parseScenario, routeColor } from './scenario'
import type { Scenario } from '../types'

const make = (): Scenario => ({ schemaVersion: 1, id: 's1', name: '시험', updatedAt: '2026-09-29T00:00:00.000Z', dataVersion: '2026-09-29', routes: [{ id: 'r1', name: '가상 1호선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37.01]] }, stations: [{ id: 'a', name: 'A', coordinate: [127, 37] }, { id: 'b', name: 'B', coordinate: [127.01, 37.01], connectsToStationId: 'x' }] }] })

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
