import { describe, expect, it } from 'vitest'
import { appendProposal, catchmentMatcher, compareDemand, compareProposal, parseDemandDataset, parseDemandStudy, parseProposalGeometry, parseProposalReference, parseStationProposalRuns, type DemandStudy, type ProposalReference } from './proposalPlanning'
import { blankScenario, parseScenario } from './scenario'
import { moveAnchor } from './alignment'
import { proposalReferenceFeatures } from './mapFeatures'
import type { Baseline } from './baseline'
import type { Coordinate } from '../types'

const A: Coordinate = [127, 37.5], B: Coordinate = [127.02, 37.5]
const reference = (): ProposalReference => ({ schemaVersion: 1, lineId: 'actual-proposal', name: '실제 제안 시험 입력', planSource: { name: '시험 계획', url: 'https://example.com/plan', date: null, verifiedAt: '2026-10-05' }, alignmentSource: { name: '시험 선형', url: 'https://example.com/alignment', date: null, quality: 'digitized', crs: 'EPSG:4326', accuracyMetres: null, fileSha256: 'a'.repeat(64), usageTerms: '테스트용 합성 자료' }, geometry: { type: 'LineString', coordinates: [A, B] } })
const study = (): DemandStudy => ({ fileSha256: 'b'.repeat(64), catchmentMetres: 800, dataset: { schemaVersion: 1, sourceName: '시험 통계', sourceUrl: 'https://example.com/data', sourceDate: '2024-12-31', year: 2024, metric: 'population', unit: '명', coverage: 'complete', coverageBbox: [126, 37, 128, 38], points: [{ id: 'a', coordinate: A, value: 100 }, { id: 'b', coordinate: B, value: 50 }, { id: 'hidden', coordinate: A, value: null }] } })
const baseline = (): Baseline => ({ coverage: { schemaVersion: 1, regionId: 'test', label: '시험', bbox: [126, 37, 128, 38], asOf: '2026-10-05', completeness: 'draft', reviewedSources: [] }, error: null, tracks: [], lines: [], stations: [] })

it('bounds synchronous comparison work for valid large datasets and dense station buckets', () => {
  const input = study()
  input.dataset.points = Array.from({ length: 2000 }, (_, i) => ({ id: String(i), coordinate: A, value: 1 }))
  const routes = Array.from({ length: 50 }, (_, i) => ({ id: String(i), name: '대안', geometry: reference().geometry, stations: Array.from({ length: 500 }, (_, j) => ({ id: String(j), name: '역', coordinate: B, along: { segment: 0, t: 1 } })) }))
  expect(compareDemand(routes, input, baseline()).every(row => row.calculationLimited && row.newlyCoveredValue === null)).toBe(true)
  const large = appendProposal(blankScenario('test'), reference()).routes[1]
  large.proposalReference!.geometry.coordinates = Array.from({ length: 2000 }, (_, i) => [127 + i / 100000, 37.5])
  large.geometry.coordinates = structuredClone(large.proposalReference!.geometry.coordinates)
  expect(compareProposal(large)).toMatchObject({ comparisonLimited: true, maxVertexDeviationMetres: null })
})

describe('proposal provenance and shape', () => {
  it('adopts only real supplied geometry and preserves the original through manual edits and JSON roundtrip', () => {
    const base = blankScenario('2026-10-05'), source = reference()
    const next = appendProposal(base, source)
    next.routes[1] = moveAnchor(next.routes[1], 1, [127.03, 37.51])
    expect(source.geometry.coordinates).toEqual([A, B])
    expect(next.routes[1].proposalReference!.geometry.coordinates).toEqual([A, B])
    expect(compareProposal(next.routes[1])?.changed).toBe(true)
    expect(compareProposal(next.routes[1])?.maxVertexDeviationMetres).toBeGreaterThan(100)
    const restored = parseScenario(JSON.parse(JSON.stringify(next)))
    expect(restored).toEqual(next)
    const active = { ...restored, routes: [restored.routes[1], restored.routes[0]] }
    expect(proposalReferenceFeatures(active).features[0].geometry).toEqual(source.geometry)
    expect(base.routes).toHaveLength(1)
  })
  it('rejects projected, oversized, degenerate, multipart and malformed files instead of inventing a path', () => {
    for (const value of [{ type: 'LineString', coordinates: [[200000, 400000], [200100, 400100]] }, { type: 'LineString', coordinates: [A, A] }, { type: 'MultiLineString', coordinates: [[A, B]] }, { type: 'LineString', coordinates: Array.from({ length: 2001 }, () => A) }, { type: 'LineString', coordinates: [A, B], crs: { name: 'EPSG:5179' } }]) expect(() => parseProposalGeometry(value)).toThrow()
    expect(parseProposalGeometry({ type: 'Feature', geometry: reference().geometry, properties: {} })).toEqual(reference().geometry)
  })
  it('rejects invalid dates, untrusted URL protocols and missing provenance or usage conditions', () => {
    for (const mutate of [(r: ProposalReference) => { r.alignmentSource.date = '2026-02-30' }, (r: ProposalReference) => { r.alignmentSource.url = 'javascript:alert(1)' }, (r: ProposalReference) => { r.alignmentSource.fileSha256 = '' }, (r: ProposalReference) => { r.alignmentSource.usageTerms = '' }]) { const r = reference(); mutate(r); expect(() => parseProposalReference(r)).toThrow() }
    const r = reference(); r.planSource.verifiedAt = '2026-99-01'; expect(() => parseProposalReference(r)).toThrow('계획 자료')
  })
})

describe('demand observations', () => {
  it('preserves source year, null suppression and file digest through scenario persistence', () => {
    const original = { ...blankScenario('2026-10-05'), demandStudy: study() }
    const restored = parseScenario(JSON.parse(JSON.stringify(original)))
    expect(restored).toEqual(original)
    expect(restored.demandStudy!.dataset.points[2].value).toBeNull()
    expect(() => parseDemandStudy({ ...study(), catchmentMetres: Infinity })).toThrow()
  })
  it('rejects duplicate IDs, non-finite values, out-of-range points and unsupported metrics', () => {
    for (const mutate of [(s: DemandStudy) => { s.dataset.points[1].id = 'a' }, (s: DemandStudy) => { s.dataset.points[0].value = Infinity }, (s: DemandStudy) => { s.dataset.points[0].value = -1 }, (s: DemandStudy) => { s.dataset.points[0].coordinate = [130, 37.5] }]) { const s = study(); mutate(s); expect(() => parseDemandDataset(s.dataset)).toThrow() }
    expect(() => parseDemandDataset({ ...study().dataset, metric: 'ridership_prediction' })).toThrow()
  })
  it('deduplicates overlapping station catchments and counts only observed positive or zero values', () => {
    const route = appendProposal(blankScenario('2026-10-05'), reference()).routes[1]
    route.stations = [{ id: 'a', name: 'A', coordinate: A, along: { segment: 0, t: 0 } }, { id: 'duplicate', name: '중복 역세권', coordinate: A, along: { segment: 0, t: 0 } }, { id: 'b', name: 'B', coordinate: B, along: { segment: 0, t: 1 } }]
    const network = baseline()
    const meta = { mode: 'urban' as const, geometry: null, geometryQuality: 'unknown' as const, sourceName: '시험', sourceUrl: 'https://example.com', sourceDate: null, verifiedAt: '2026-10-05', note: '' }
    network.lines = [{ ...meta, id: 'operating', name: '운영', status: 'operating' }, { ...meta, id: 'planned', name: '계획', status: 'network_plan' }]
    network.stations = [{ id: 'a', name: 'A', coordinate: A, lineIds: ['operating'], sourceName: '시험', sourceUrl: 'https://example.com', sourceDate: null }, { id: 'b', name: 'B', coordinate: B, lineIds: ['planned'], sourceName: '시험', sourceUrl: 'https://example.com', sourceDate: null }]
    const row = compareDemand([route], study(), network)[0]
    expect(row).toMatchObject({ coveredValue: 150, newlyCoveredValue: 50, unknownPoints: 1, coveredPoints: 3, complete: false })
    expect(compareDemand([route], study(), { ...network, error: '자료 누락' })[0].newlyCoveredValue).toBeNull()
    expect(compareDemand([route], study(), { ...network, coverage: { ...network.coverage!, bbox: [127, 37, 128, 38] } })[0].newlyCoveredValue).toBeNull()
    route.stations[0].along = undefined; route.stations[1].along = undefined
    expect(compareDemand([route], study(), network)[0].coveredValue).toBe(50)
  })
  it('indexed station catchments agree with exact small-radius distance membership', () => {
    const match = catchmentMatcher([A, B], 800)
    expect(match(A)).toBe(true); expect(match([127.002, 37.503])).toBe(true)
    expect(match([127.01, 37.6])).toBe(false)
  })
  it('persists historical station proposal assumptions without claiming deleted stations remain current', () => {
    const s = study(), runs = [{ createdAt: '2026-10-05T01:00:00Z', source: { name: s.dataset.sourceName, url: s.dataset.sourceUrl, date: s.dataset.sourceDate, year: s.dataset.year, metric: s.dataset.metric, fileSha256: s.fileSha256 }, settings: { catchmentMetres: 800, minSpacingMetres: 900, maxStations: 2 }, addedStationIds: ['historical-id'] }]
    const scenario = blankScenario('2026-10-05'); scenario.routes[0].stationProposalRuns = parseStationProposalRuns(runs)
    expect(parseScenario(JSON.parse(JSON.stringify(scenario))).routes[0].stationProposalRuns).toEqual(runs)
    expect(() => parseStationProposalRuns([{ ...runs[0], settings: { ...runs[0].settings, minSpacingMetres: NaN } }])).toThrow()
  })
})
