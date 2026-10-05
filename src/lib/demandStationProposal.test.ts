import { expect, it } from 'vitest'
import { suggestDemandStations } from './demandStationProposal'
import type { DemandStudy, ProposalReference } from './proposalPlanning'
import type { Baseline } from './baseline'
import type { Coordinate, ScenarioRoute } from '../types'
import { parseScenario } from './scenario'
import { sampleAlignment } from './alignment'
import { planarDistance } from './stationAlong'

const evidence = { sourceName: '시험 자료', sourceUrl: 'https://example.com/source', sourceDate: '2026-10-05' }
const reference = (): ProposalReference => ({ schemaVersion: 1, lineId: 'plan', name: '제안선', planSource: { name: evidence.sourceName, url: evidence.sourceUrl, date: evidence.sourceDate, verifiedAt: '2026-10-05' }, alignmentSource: { name: evidence.sourceName, url: evidence.sourceUrl, date: evidence.sourceDate, crs: 'EPSG:4326', quality: 'digitized', accuracyMetres: 10, fileSha256: 'a'.repeat(64), usageTerms: '시험' }, geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37]] } })
const route = (): ScenarioRoute => ({ id: 'route', name: '제안선', geometry: reference().geometry, stations: [], proposalReference: reference() })
const baseline = (): Baseline => ({ coverage: { schemaVersion: 1, regionId: 'test', label: '시험', bbox: [126, 36, 129, 39], asOf: '2026-10-05', completeness: 'draft', reviewedSources: [] }, tracks: [], stations: [], lines: [], error: null })
const study = (points: { coordinate: Coordinate; value: number | null }[]): DemandStudy => ({ catchmentMetres: 300, fileSha256: 'b'.repeat(64), dataset: { schemaVersion: 1, ...evidence, year: 2026, metric: 'population', unit: '명', coverage: 'sample', coverageBbox: [126, 36, 129, 39], points: points.map((p, i) => ({ id: `p${i}`, ...p })) } })
const settings = { maxStations: 5, minSpacingMetres: 500 }

it('requires loaded baseline coverage without an error before comparing operating catchments', () => {
  const s = study([{ coordinate: [127.05, 37], value: 100 }])
  const missing = baseline(); missing.coverage = null
  expect(() => suggestDemandStations(route(), s, missing, settings)).toThrow('기준망 자료가 부족')
  const failed = baseline(); failed.error = '불러오기 실패'
  expect(() => suggestDemandStations(route(), s, failed, settings)).toThrow('기준망 자료가 부족')
  expect(suggestDemandStations(route(), s, baseline(), settings).coveredValue).toBe(100)
})

it('excludes candidate catchments crossing baseline coverage bounds and accepts interior candidates', () => {
  const b = baseline(); b.coverage!.bbox = [127.049, 36.99, 127.1, 37.01]
  const result = suggestDemandStations(route(), study([{ coordinate: [127.05, 37], value: 500 }, { coordinate: [127.08, 37], value: 100 }]), b, settings)
  expect(result.addedStationIds).toHaveLength(1)
  expect(result.route.stations[0].coordinate).toEqual([127.08, 37])
  expect(result.coveredValue).toBe(100)
})

it('requires proposal evidence and omits unknown, zero and off-corridor observations', () => {
  const r = route(); delete r.proposalReference
  expect(() => suggestDemandStations(r, study([{ coordinate: [127.05, 37], value: 100 }]), baseline(), settings)).toThrow('선형 근거')
  const result = suggestDemandStations(route(), study([{ coordinate: [127.05, 37], value: null }, { coordinate: [127.04, 37], value: 0 }, { coordinate: [127.06, 38], value: 500 }]), baseline(), settings)
  expect(result.addedStationIds).toEqual([]); expect(result.coveredValue).toBe(0)
  expect(() => suggestDemandStations(route(), study([]), baseline(), settings)).toThrow('수요 자료')
})

it('preserves the supplied geometry and projects only actual source locations', () => {
  const r = route(), snapshot = structuredClone(r)
  const result = suggestDemandStations(r, study([{ coordinate: [127.05, 37.001], value: 100 }]), baseline(), settings)
  expect(r).toEqual(snapshot); expect(result.route.geometry).toEqual(snapshot.geometry)
  expect(result.route.proposalReference).toEqual(snapshot.proposalReference)
  expect(result.route.stations[0].coordinate).toEqual([127.05, 37])
  expect(result.route.stations[0].along!.t).toBeCloseTo(0.5)
  const saved = { schemaVersion: 1, id: 's', name: '안', updatedAt: '2026-10-05T00:00:00.000Z', dataVersion: '2026-10-05', routes: [result.route] }
  expect(parseScenario(JSON.parse(JSON.stringify(saved))).routes[0]).toEqual(result.route)
})

it('excludes operating service catchments while allowing planned stations', () => {
  const b = baseline()
  b.lines = [{ id: 'existing', name: '선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', ...evidence, verifiedAt: '2026-10-05', note: '' }]
  b.stations = [{ id: 'existing-station', name: '역', lineIds: ['existing'], coordinate: [127.05, 37], ...evidence }]
  const s = study([{ coordinate: [127.05, 37], value: 100 }])
  expect(suggestDemandStations(route(), s, b, settings).addedStationIds).toHaveLength(0)
  b.lines[0].status = 'network_plan'
  expect(suggestDemandStations(route(), s, b, settings).coveredValue).toBe(100)
})

it('maximizes newly covered observations and counts each overlapping point once', () => {
  const result = suggestDemandStations(route(), study([{ coordinate: [127.02, 37], value: 30 }, { coordinate: [127.021, 37], value: 40 }, { coordinate: [127.08, 37], value: 50 }, { coordinate: [127.08, 37], value: null }]), baseline(), settings)
  expect(result.addedStationIds).toHaveLength(2)
  expect(result.coveredValue).toBe(120)
  const first = suggestDemandStations(route(), study([{ coordinate: [127.02, 37], value: 30 }, { coordinate: [127.021, 37], value: 40 }, { coordinate: [127.08, 37], value: 50 }]), baseline(), { ...settings, maxStations: 1 })
  expect(first.coveredValue).toBe(70)
})

it('keeps existing stations, ignores unbound stations for coverage, and respects spacing', () => {
  const r = route()
  r.stations = [{ id: 'bound', name: '기존', coordinate: [127.02, 37], along: { segment: 0, t: 0.2 } }, { id: 'unbound', name: '선 밖', coordinate: [127.08, 37] }]
  const result = suggestDemandStations(r, study([{ coordinate: [127.02, 37], value: 500 }, { coordinate: [127.025, 37], value: 400 }, { coordinate: [127.08, 37], value: 100 }]), baseline(), { ...settings, minSpacingMetres: 1000 })
  expect(result.addedStationIds).toHaveLength(1); expect(result.coveredValue).toBe(100)
  expect(result.route.stations.map(s => s.id)).toEqual(['bound', result.addedStationIds[0], 'unbound'])
  expect(result.route.stations[0]).toEqual(r.stations[0]); expect(result.route.stations[2]).toEqual(r.stations[1])
})

it('uses sampled path length rather than direct endpoint distance for spacing', () => {
  const r = route()
  r.alignment = { anchors: [[127, 37], [127.01, 37]], controls: [null], paths: [[[127, 37], [127, 37.02], [127.01, 37.02], [127.01, 37]]] }
  r.geometry.coordinates = sampleAlignment(r.alignment)
  const a: Coordinate = [127, 37.001], b: Coordinate = [127.01, 37.001]
  expect(planarDistance(a, b)).toBeLessThan(1000)
  const result = suggestDemandStations(r, study([{ coordinate: a, value: 50 }, { coordinate: b, value: 70 }]), baseline(), { ...settings, minSpacingMetres: 2000 })
  expect(result.addedStationIds).toHaveLength(2)
  expect(result.route.geometry).toEqual(r.geometry)
  expect(result.route.stations[0].along!.t).toBeLessThan(result.route.stations[1].along!.t)
})

it.each([{ maxStations: 0, minSpacingMetres: 500 }, { maxStations: 21, minSpacingMetres: 500 }, { maxStations: 1.5, minSpacingMetres: 500 }, { maxStations: 1, minSpacingMetres: 99 }, { maxStations: 1, minSpacingMetres: 5001 }, { maxStations: 1, minSpacingMetres: Infinity }])('rejects invalid settings %j', invalid => {
  expect(() => suggestDemandStations(route(), study([{ coordinate: [127.05, 37], value: 100 }]), baseline(), invalid)).toThrow('1~20')
})

it('enforces point and station counts and work limits before expensive candidate calculations', () => {
  expect(() => suggestDemandStations(route(), study(Array.from({ length: 2001 }, () => ({ coordinate: [127.05, 37] as Coordinate, value: 1 }))), baseline(), settings)).toThrow('수요 자료')
  const r = route(); r.stations = Array.from({ length: 500 }, (_, i) => ({ id: `s${i}`, name: '역', coordinate: [128, 38] }))
  expect(() => suggestDemandStations(r, study([{ coordinate: [127.05, 37], value: 100 }]), baseline(), settings)).toThrow('500')
  r.stations.pop()
  expect(suggestDemandStations(r, study([{ coordinate: [127.02, 37], value: 100 }, { coordinate: [127.08, 37], value: 100 }]), baseline(), settings).route.stations).toHaveLength(500)
  const costly = route(); costly.geometry.coordinates = Array.from({ length: 2000 }, (_, i) => [127 + i / 20000, 37])
  expect(() => suggestDemandStations(costly, study(Array.from({ length: 2000 }, () => ({ coordinate: [127.05, 37] as Coordinate, value: 1 }))), baseline(), { maxStations: 20, minSpacingMetres: 500 })).toThrow('계산량 상한')
})
