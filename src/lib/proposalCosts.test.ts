import { expect, it } from 'vitest'
import { estimateProposalCost, parseRouteCostStudy, type RouteCostStudy } from './proposalCosts'
import type { ScenarioRoute } from '../types'
import { polylineLength } from './stationAlong'
import { parseScenario } from './scenario'

const route = (): ScenarioRoute => ({ id: 'r', name: '시험', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37], [127.02, 37]] }, stations: [] })
const study = (): RouteCostStudy => ({ schemaVersion: 1, basisGeometry: route().geometry, sectionKinds: ['new', 'reuse'], baseYear: 2026, sourceName: '사용자 가정: 시험 단가', sourceUrl: null, newUnitCost: { low: 100, high: 200 }, reuseUnitCost: { low: 10, high: 20 } })

it('prices explicitly classified new and reuse lengths using the provided ranges', () => {
  const r = route(), estimate = estimateProposalCost(r, study())
  const length = polylineLength(r.geometry.coordinates.slice(0, 2))
  expect(estimate.stale).toBe(false); expect(estimate.unknownMetres).toBe(0)
  expect(estimate.newMetres).toBeCloseTo(length); expect(estimate.reuseMetres).toBeCloseTo(length)
  expect(estimate.low).toBeCloseTo(length / 1000 * 110); expect(estimate.high).toBeCloseTo(length / 1000 * 220)
})

it('keeps missing applicable rates and unclassified lengths unknown rather than zero', () => {
  const missing = study(); missing.newUnitCost = null
  expect(estimateProposalCost(route(), missing)).toMatchObject({ low: null, high: null, stale: false })
  const unknown = study(); unknown.sectionKinds[1] = 'unknown'
  expect(estimateProposalCost(route(), unknown)).toMatchObject({ low: null, high: null })
  expect(estimateProposalCost(route(), unknown).unknownMetres).toBeGreaterThan(0)
  const unused = study(); unused.sectionKinds = ['new', 'new']; unused.reuseUnitCost = null
  expect(estimateProposalCost(route(), unused).low).not.toBeNull()
})

it('invalidates classified estimates after geometry edits or section count changes', () => {
  const changed = route(); changed.geometry.coordinates[1][1] = 37.01
  expect(estimateProposalCost(changed, study())).toMatchObject({ stale: true, low: null, high: null, newMetres: 0, reuseMetres: 0 })
  const counts = study(); counts.sectionKinds = ['new']
  expect(estimateProposalCost(route(), counts).stale).toBe(true)
})

it('measures actual sampled paths rather than their endpoint chord', () => {
  const r = route(); r.alignment = { anchors: r.geometry.coordinates, controls: [null, null], paths: [[[127, 37], [127.005, 37.01], [127.01, 37]], null] }
  r.geometry.coordinates = [[127, 37], [127.005, 37.01], [127.01, 37], [127.02, 37]]
  const s = study(); s.basisGeometry = r.geometry
  expect(estimateProposalCost(r, s).newMetres).toBeGreaterThan(2000)
})

it.each([
  { newUnitCost: { low: 0, high: 100 } }, { newUnitCost: { low: NaN, high: 100 } }, { newUnitCost: { low: 100, high: Infinity } }, { newUnitCost: { low: 200, high: 100 } }, { newUnitCost: { low: 100, high: 1e16 } },
  { sourceUrl: 'javascript:alert(1)' }, { sourceUrl: 'https://user:pass@example.com/' }, { sourceName: '' }, { sourceName: 'x'.repeat(501) }, { baseYear: 1899 }, { sectionKinds: ['nearby'] },
])('rejects invalid cost input %j', invalid => {
  expect(() => parseRouteCostStudy({ ...study(), ...invalid })).toThrow('공사비')
})

it('clones validated geometry and classification metadata', () => {
  const original = study(), clean = parseRouteCostStudy(original)
  clean.basisGeometry.coordinates[0][0] = 128; clean.sectionKinds[0] = 'unknown'
  expect(original.basisGeometry.coordinates[0][0]).toBe(127); expect(original.sectionKinds[0]).toBe('new')
})

it('still imports existing schema 1 routes without cost metadata', () => {
  const file = { schemaVersion: 1, id: 's', name: '안', updatedAt: '2026-10-05T00:00:00.000Z', dataVersion: '2026-10-05', routes: [route()] }
  expect(parseScenario(JSON.parse(JSON.stringify(file)))).toEqual({ ...file, schemaVersion: 2 })
})

it('preserves source-based cost assumptions across scenario JSON and rejects invalid saved metadata', () => {
  const file = { schemaVersion: 1, id: 's', name: '안', updatedAt: '2026-10-05T00:00:00.000Z', dataVersion: '2026-10-05', routes: [{ ...route(), costStudy: study() }] }
  expect(parseScenario(JSON.parse(JSON.stringify(file)))).toEqual({ ...file, schemaVersion: 2 })
  file.routes[0].costStudy.sourceUrl = 'javascript:alert(1)'
  expect(() => parseScenario(file)).toThrow('공사비')
})
