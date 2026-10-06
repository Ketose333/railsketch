import { afterEach, expect, it, vi } from 'vitest'
import { loadBaseline } from './baseline'

afterEach(() => vi.unstubAllGlobals())

it('validates radial metadata and closed source boundaries before use', async () => {
  const radialScope = { center: [126.969468, 37.557863], radiusMetres: 300000, earthRadiusMetres: 6371008.8, centerName: '서울역', centerSourceUrl: 'https://www.data.go.kr/data/15067652/fileData.do', centerSourceDate: '2025-07-11' }
  const geometry = { type: 'MultiPolygon', coordinates: [[[[126, 35], [130, 35], [130, 38], [126, 38], [126, 35]]]] }
  const coverage = { schemaVersion: 1, regionId: 'radial', label: '서울역 중심 300km', bbox: [123.52, 34.8, 130.4, 40.32], radialScope, sourceBoundary: { sourceUrl: 'https://download.geofabrik.de/asia/south-korea.poly', retrievedAt: '2026-10-05', sourceSha256: 'a'.repeat(64), geometry }, asOf: '2026-10-05', completeness: 'draft', reviewedSources: [] }
  const read = async (value: unknown) => {
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => url.endsWith('coverage.json') ? value : [] }))
    return loadBaseline()
  }
  expect((await read(coverage)).coverage?.radialScope?.radiusMetres).toBe(300000)
  expect((await read({ ...coverage, regionId: 'south-korea', sourceBoundary: undefined })).coverage).toBeNull()
  expect((await read({ ...coverage, radialScope: { ...radialScope, radiusMetres: -1 } })).coverage).toBeNull()
  expect((await read({ ...coverage, sourceBoundary: { ...coverage.sourceBoundary, geometry: { type: 'MultiPolygon', coordinates: [[[[126, 35], [130, 35], [130, 38], [126, 38]]]] } } })).coverage).toBeNull()
})

it('keeps available layers when one baseline file fails', async () => {
  const coverage = { schemaVersion: 1, regionId: 'pilot', label: '시험', bbox: [126.9, 37.5, 127, 37.6], asOf: '2026-09-29', completeness: 'draft', reviewedSources: [] }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('track-segments.json')) throw TypeError('Failed to fetch')
    const data = url.endsWith('coverage.json') ? coverage : url.endsWith('rail-lines.json') ? [{ id: 'line', name: '검증 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '시험', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-09-29', note: '', trackSegmentIds: [] }] : []
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data }
  })
  const result = await loadBaseline()
  expect(result.coverage?.regionId).toBe('pilot')
  expect(result.lines).toHaveLength(1)
  expect(result.tracks).toEqual([])
  expect(result.error).toContain('track-segments.json: Failed to fetch')
})

it('rejects malformed array entries without discarding other layers', async () => {
  const coverage = { schemaVersion: 1, regionId: 'pilot', label: '시험', bbox: [126.9, 37.5, 127, 37.6], asOf: '2026-09-29', completeness: 'draft', reviewedSources: [] }
  vi.stubGlobal('fetch', async (url: string) => {
    const data = url.endsWith('coverage.json') ? coverage : url.endsWith('stations.json') ? [{ id: 'broken', name: '역', lineIds: [], coordinate: [200, 37], sourceName: '시험', sourceUrl: 'https://example.org', sourceDate: '2026-09-29' }] : url.endsWith('track-segments.json') ? [{ id: 'track', geometry: { type: 'LineString', coordinates: [[127, 37], [127.001, 37]] }, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: '2026-09-29', railway: 'rail', osmWayId: 123 }] : []
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data }
  })
  const result = await loadBaseline()
  expect(result.coverage?.asOf).toBe('2026-09-29')
  expect(result.stations).toEqual([])
  expect(result.tracks).toHaveLength(1)
  expect(result.error).toContain('stations.json 형식')
})

it('rejects entries whose sourceUrl is not http(s)', async () => {
  const coverage = { schemaVersion: 1, regionId: 'pilot', label: '시험', bbox: [126.9, 37.5, 127, 37.6], asOf: '2026-09-29', completeness: 'draft', reviewedSources: [] }
  vi.stubGlobal('fetch', async (url: string) => {
    const data = url.endsWith('coverage.json') ? coverage : url.endsWith('rail-lines.json') ? [{ id: 'line', name: '노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '시험', sourceUrl: 'javascript:alert(1)', sourceDate: null, verifiedAt: '2026-09-29', note: '' }] : []
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data }
  })
  const result = await loadBaseline()
  expect(result.lines).toEqual([])
  expect(result.error).toContain('rail-lines.json 형식')
})

it('requires a paired and safe station name source when present', async () => {
  const station = { id: 'maglev', name: '인천공항 제1 여객터미널', lineIds: ['maglev'], coordinate: [126.45255, 37.447322],
    sourceName: 'OSM', sourceUrl: 'https://www.openstreetmap.org/node/3832481411', sourceDate: '2026-09-28',
    nameSourceName: '인천국제공항공사', nameSourceUrl: 'https://www.airport.kr/ap_ko/985/subview.do' }
  const read = async (entry: unknown) => {
    vi.stubGlobal('fetch', async (url: string) => ({ ok: true, status: 200, headers: { get: () => 'application/json' },
      json: async () => url.endsWith('stations.json') ? [entry] : [] }))
    return loadBaseline()
  }
  expect((await read(station)).stations).toEqual([station])
  expect((await read({ ...station, nameSourceDate: '2025-12-15' })).stations[0].nameSourceDate).toBe('2025-12-15')
  expect((await read({ ...station, nameSourceDate: 'not-a-date' })).stations).toEqual([])
  expect((await read({ ...station, nameSourceDate: '2025-12-15', nameSourceName: undefined })).stations).toEqual([])
  expect((await read({ ...station, nameSourceUrl: 'javascript:alert(1)' })).stations).toEqual([])
  const { nameSourceUrl: _unused, ...missingUrl } = station
  expect((await read(missingUrl)).stations).toEqual([])
})
