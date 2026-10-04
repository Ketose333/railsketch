import { afterEach, expect, it, vi } from 'vitest'
import { loadBaseline } from './baseline'

afterEach(() => vi.unstubAllGlobals())

it('keeps available layers when one baseline file fails', async () => {
  const coverage = { schemaVersion: 1, regionId: 'pilot', label: '시험', bbox: [126.9, 37.5, 127, 37.6], asOf: '2026-09-29', completeness: 'draft', reviewedSources: [] }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('track-segments.json')) throw Error('선로 파일 없음')
    const data = url.endsWith('coverage.json') ? coverage : url.endsWith('rail-lines.json') ? [{ id: 'line', name: '검증 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '시험', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-09-29', note: '', trackSegmentIds: [] }] : []
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data }
  })
  const result = await loadBaseline()
  expect(result.coverage?.regionId).toBe('pilot')
  expect(result.lines).toHaveLength(1)
  expect(result.tracks).toEqual([])
  expect(result.error).toContain('선로 파일 없음')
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
  expect((await read({ ...station, nameSourceUrl: 'javascript:alert(1)' })).stations).toEqual([])
  const { nameSourceUrl: _unused, ...missingUrl } = station
  expect((await read(missingUrl)).stations).toEqual([])
})
