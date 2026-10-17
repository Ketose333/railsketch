import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm, unlink, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { FONT_FILES, HTML_PAGES, verifyRelease } from './verify-release.mjs'
import { parseTileIndex, parseTile } from '../src/lib/obstacleTiles'
import { parseRoadIndex, parseRoadTile, ROAD_BBOX, ROAD_ORIGIN, ROAD_TILE_SIZE } from '../src/lib/roads'
import { createHash } from 'node:crypto'
import scope from '../src/data/coverage-scope.json'
let dir
const index = (kind, tiles) => ({ schemaVersion: 1, kind, tileSize: scope.obstacleTileSizes[kind], origin: scope.origin, scope, coverageMode: 'observed-features-only', clipped: kind === 'waterway', sourceName: 'fixture source', sourceUrl: 'https://example.org/source', sourceDate: null, tiles })
const building = [{ id: 'b', kind: 'building', geometry: { type: 'Polygon', coordinates: [[[127, 37], [127.1, 37], [127.1, 37.1], [127, 37]]] } }]
async function file(path, text = 'ok') {
  await mkdir(join(dir, path, '..'), { recursive: true })
  await writeFile(join(dir, path), text)
}
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rail-release-fixture-'))
  for (const name of ['rail-lines', 'stations', 'track-segments']) await file(`data/${name}.json`, '[]')
  await file('data/coverage.json', JSON.stringify({ asOf: 'fixture' }))
  await file('data/routing-network.json', JSON.stringify({ schemaVersion: 1, dataVersion: 'fixture', completeness: 'draft', services: [], patterns: [], rideEdges: [], transfers: [], continuations: [], coverage: { supportedStationIds: [], unsupportedStationIds: [] } }))
  await file('index.html', '<script type="module" src="/assets/index-a1.js"></script><link href="/assets/index-a1.css"><link href="/favicon.svg"><a href="/editor">편집기</a><a href="/data-sources">출처</a>')
  await file('editor.html', '<script type="module" src="/assets/app-a1.js"></script><link href="/assets/app-a1.css"><link href="/favicon.svg"><a href="/">대문</a>')
  for (const path of ['assets/index-a1.js', 'favicon.svg', 'maplibre-gl-shared.mjs']) await file(path)
  await file('assets/app-a1.js', 'import * as maplibregl from "/maplibre-gl.mjs"; const map = new maplibregl.Map({})')
  await file('maplibre-gl.mjs', 'import "./maplibre-gl-shared.mjs"; export class Map {}')
  await file('assets/index-a1.css', '@font-face{src:url(/fonts/SeoulNamsanEB-ksx1001.woff2) format("woff2")}')
  await file('assets/app-a1.css', '.maplibregl-map{}')
  for (const path of FONT_FILES) await file(path, 'wOF2' + 'x'.repeat(100))
  await file('maplibre-gl-worker.mjs', 'import "./maplibre-gl-shared.mjs";')
  await file('404.html', '<a href="/">홈</a>')
  await file('data-sources.html', '<script type="module" src="/assets/sources-a1.js"></script><link href="/assets/sources-a1.css"><a href="data/stations.json">역 자료</a><a href="/">대문</a><a href="#top">맨 위로</a>')
  for (const path of ['assets/sources-a1.js', 'assets/sources-a1.css']) await file(path)
  await file('data/obstacles/waterway/index.json', JSON.stringify(index('waterway', { '0_0': { count: 1 } })))
  await file('data/obstacles/waterway/tiles/0_0.json', '[{"id":"a","kind":"waterway","geometry":{"type":"LineString","coordinates":[[127,37],[127.1,37.1]]}}]')
})
afterEach(async () => { await rm(dir, { recursive: true, force: true }) })
describe('static release bundle gate', () => {
  it.each([['scope', undefined], ['scope', { mode: 'radial' }], ['origin', [126, 36.5]], ['tileSize', 0.02], ['coverageMode', undefined]])('rejects stale obstacle coverage %s=%j', async (field, value) => {
    const stale = index('waterway', { '0_0': { count: 1 } })
    stale[field] = value
    await file('data/obstacles/waterway/index.json', JSON.stringify(stale))
    await expect(verifyRelease(dir)).rejects.toThrow('색인 범위 또는 격자')
  })
  it('checks referenced files and distinguishes omitted building data from zero obstacles', async () => {
    const result = await verifyRelease(dir)
    expect(result.building).toContain('판정 불가')
    expect(result.waterway).toContain('참조 파일 확인')
    expect(result.expectedMime['.mjs']).toBe('text/javascript')
    expect(result.limitation).toContain('별도 확인')
  })
  it.each(['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs', '404.html', 'editor.html', 'data-sources.html', 'assets/app-a1.js', 'assets/sources-a1.css', ...FONT_FILES, 'data/obstacles/waterway/tiles/0_0.json', 'data/routing-network.json'])('rejects missing required or referenced asset %s', async path => {
    await unlink(join(dir, path))
    await expect(verifyRelease(dir)).rejects.toThrow('누락')
  })
  it('rejects an unresolved relative dependency of the native map module', async () => {
    await file('maplibre-gl.mjs', 'import "./missing-map-dependency.mjs"; export class Map {}')
    await expect(verifyRelease(dir)).rejects.toThrow('필수 파일 누락 또는 빈 파일: missing-map-dependency.mjs')
  })
  it('does not accept a namespace variable as proof that the editor imports its local map engine', async () => {
    await file('assets/app-a1.js', 'const maplibregl = {};')
    await expect(verifyRelease(dir)).rejects.toThrow('편집기 JS 번들에 지도 엔진 누락')
  })
  it('rejects an HTML reference escaping the bundle', async () => {
    await file('data-sources.html', '<a href="../private.json">자료</a>')
    await expect(verifyRelease(dir)).rejects.toThrow('범위 밖')
  })
  it('validates building tiles when an index is shipped', async () => {
    await file('data/obstacles/building/index.json', JSON.stringify(index('building', { '1_1': { count: 1 } })))
    await expect(verifyRelease(dir)).rejects.toThrow('누락')
    await file('data/obstacles/building/tiles/1_1.json', JSON.stringify(building))
    expect((await verifyRelease(dir)).building).toContain('포함')
  })
  it('uses fixtures accepted by the actual runtime parsers', () => {
    expect(() => parseTileIndex(index('building', { '1_1': { count: 1 } }), 'building')).not.toThrow()
    expect(() => parseTile(building, 'building')).not.toThrow()
  })
  it.each(['tileSize', 'origin', 'clipped', 'sourceName', 'sourceUrl', 'sourceDate'])('rejects the missing runtime index field %s', async name => {
    const value = index('waterway', { '0_0': { count: 1 } })
    delete value[name]
    expect(() => parseTileIndex(value, 'waterway')).toThrow()
    await file('data/obstacles/waterway/index.json', JSON.stringify(value))
    await expect(verifyRelease(dir)).rejects.toThrow('잘못된 색인')
  })
  it.each([
    { type: 'Polygon', coordinates: [] },
    { type: 'Polygon', coordinates: [[[127, 37]]] },
    { type: 'LineString', coordinates: [[181, 37], [127, 37]] },
    { type: 'MultiPolygon', coordinates: [] },
  ])('rejects geometry also rejected by the runtime: %j', async geometry => {
    const rows = [{ id: 'a', kind: 'waterway', geometry }]
    expect(() => parseTile(rows, 'waterway')).toThrow()
    await file('data/obstacles/waterway/tiles/0_0.json', JSON.stringify(rows))
    await expect(verifyRelease(dir)).rejects.toThrow('내용 불일치')
  })
  it('rejects incorrect tile counts', async () => {
    await file('data/obstacles/waterway/tiles/0_0.json', '[]')
    await expect(verifyRelease(dir)).rejects.toThrow('내용 불일치')
  })
  it.each([{ maxFiles: 1 }, { maxFileBytes: 1 }, { maxInitialBytes: 1 }, { maxTileBytes: 1 }])('enforces deployment limits %j', async limits => {
    await expect(verifyRelease(dir, limits)).rejects.toThrow('초과')
  })
  it.each(['.env', '.env.local', '.git/config', 'functions/test.js', '_worker.js', '_routes.json', 'assets/app.js.map', 'server.pem'])('rejects forbidden deployment file %s', async path => {
    await file(path)
    await expect(verifyRelease(dir)).rejects.toThrow('배포 금지')
  })
  it('rejects a recognizable embedded credential without echoing the value', async () => {
    await file('assets/app-a1.js', 'ghp_' + 'a'.repeat(30))
    await expect(verifyRelease(dir)).rejects.toThrow('값 숨김')
  })
  it.each(['token', 'access_token', 'refresh_token', 'accessToken', 'refreshToken'])('rejects a hardcoded %s credential in a shipped module', async credentialName => {
    await file('assets/app-a1.js', JSON.stringify({ [credentialName]: 'fixture-value-'.repeat(3) }))
    await expect(verifyRelease(dir)).rejects.toThrow('값 숨김')
  })
  it('rejects a hardcoded authorization header', async () => {
    const value = ['Bearer', 'fixture'.repeat(5)].join(' ')
    await file('assets/app-a1.js', JSON.stringify({ Authorization: value }))
    await expect(verifyRelease(dir)).rejects.toThrow('값 숨김')
  })
  it('rejects symlinks when the platform permits creating them', async ({ skip }) => {
    try { await symlink(join(dir, 'favicon.svg'), join(dir, 'linked.svg'), 'file') }
    catch (error) {
      if (process.platform === 'win32' && ['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) return skip()
      throw error
    }
    await expect(verifyRelease(dir)).rejects.toThrow('심볼릭 링크 금지')
  })
  it('rejects private paths without echoing their contents', async () => {
    await file('assets/app-a1.js', 'const example = "C:/Users/example/private"')
    await expect(verifyRelease(dir)).rejects.toThrow('값 숨김')
  })
})

describe('multi-page site gate (#63)', () => {
  it('reports the landing, editor and source pages with the shipped font sizes', async () => {
    const result = await verifyRelease(dir)
    expect(result.pages).toEqual(HTML_PAGES)
    expect(HTML_PAGES).toEqual(['index.html', 'editor.html', 'data-sources.html'])
    expect(result.fonts).toEqual(FONT_FILES.map(name => `${name} 104 bytes`))
    expect(result.expectedMime['.woff2']).toBe('font/woff2')
  })
  it('resolves extensionless page links the way Cloudflare Pages serves them', async () => {
    await file('index.html', '<script type="module" src="/assets/index-a1.js"></script><link href="/assets/index-a1.css"><a href="/missing-page">없음</a>')
    await expect(verifyRelease(dir)).rejects.toThrow('누락')
  })
  it.each(HTML_PAGES)('requires hashed JS and CSS on %s', async page => {
    await file(page, '<a href="/">대문</a>')
    await expect(verifyRelease(dir)).rejects.toThrow(`해시 JS 참조 누락: ${page}`)
  })
  it('rejects a font that is not WOFF2 or exceeds the display-font budget', async () => {
    await file(FONT_FILES[0], 'OTTO' + 'x'.repeat(100))
    await expect(verifyRelease(dir)).rejects.toThrow('WOFF2 형식 아님')
    await file(FONT_FILES[0], 'wOF2' + 'x'.repeat(300 * 1024))
    await expect(verifyRelease(dir)).rejects.toThrow('글꼴 크기 초과')
  })
  it('rejects stylesheets pointing at missing absolute assets', async () => {
    await file('assets/index-a1.css', '@font-face{src:url("/fonts/Missing.woff2")}')
    await expect(verifyRelease(dir)).rejects.toThrow('누락')
  })
  it('requires the map engine in the editor bundle', async () => {
    await file('assets/app-a1.js', 'console.log(1)')
    await expect(verifyRelease(dir)).rejects.toThrow('편집기 JS 번들에 지도 엔진 누락')
  })
  it('keeps the map engine out of the landing page', async () => {
    await file('assets/index-a1.js', 'import maplibregl from "x"')
    await expect(verifyRelease(dir)).rejects.toThrow('대문에 지도 엔진 포함')
  })
})

describe('road reference data gate (#59)', () => {
  const tileText = JSON.stringify({ schemaVersion: 1, tile: '37_58', nodes: [[1, 127250000, 37030000], [2, 127260000, 37030000]], edges: [[10, 0, 1, 2, 0, 0, 0, 0, []]] }) + '\n'
  const roadIndex = (overrides = {}, meta = {}) => ({
    schemaVersion: 1, kind: 'road-reference', coverageMode: 'observed-features-only', scope, bbox: ROAD_BBOX, origin: ROAD_ORIGIN, tileSize: ROAD_TILE_SIZE,
    sourceName: 'OSM', sourceUrl: 'https://download.geofabrik.de/asia/south-korea.html', sourceDate: '2026-09-28',
    sourceSha256: '7ca21942bb70064b12fa4b619d1bc123a99223bd3a8a207998691ef9bf0600ff', license: 'ODbL-1.0',
    roadKinds: ['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link'], nodeFields: ['id', 'lonE6', 'latE6'],
    edgeFields: ['wayId', 'segment', 'fromNode', 'toNode', 'kind', 'bridge', 'tunnel', 'layer', 'shape'], coordinateScale: 1000000,
    tiles: { '37_58': { edges: 1, nodes: 2, bytes: Buffer.byteLength(tileText), sha256: createHash('sha256').update(tileText).digest('hex'), ...meta } }, ...overrides,
  })
  async function roads(overrides, meta) {
    await file('data/roads/index.json', JSON.stringify(roadIndex(overrides, meta)))
    await file('data/roads/37_58.json', tileText)
  }

  it('keeps builds without road data valid', async () => {
    expect((await verifyRelease(dir)).roads).toContain('미포함')
  })
  it('accepts road tiles whose size and SHA-256 match the index and the runtime parser', async () => {
    await roads()
    expect((await verifyRelease(dir)).roads).toContain('SHA-256 확인')
    const index = parseRoadIndex(roadIndex())
    expect(() => parseRoadTile(JSON.parse(tileText), '37_58', index.tiles['37_58'])).not.toThrow()
  })
  it.each([
    ['해시 불일치', {}, { sha256: '0'.repeat(64) }],
    ['크기 불일치', {}, { bytes: 1 }],
    ['내용 불일치', {}, { edges: 2 }],
    ['잘못된 도로 색인', { sourceSha256: '0'.repeat(64) }, {}],
    ['잘못된 도로 색인', { license: 'CC0' }, {}],
  ])('rejects %s', async (message, overrides, meta) => {
    await roads(overrides, meta)
    await expect(verifyRelease(dir)).rejects.toThrow(message)
  })
  it.each([
    ['roadKinds', ['primary', 'motorway']], ['edgeFields', ['wayId']], ['nodeFields', ['id']], ['coordinateScale', 1000],
    ['origin', [0, 0]], ['bbox', [-180, -90, 180, 90]], ['tileSize', 0.000001],
    ['scope', undefined], ['scope', { mode: 'radial' }], ['coverageMode', undefined],
  ])('rejects a road index whose %s differs from the runtime parser', async (field, value) => {
    await roads({ [field]: value })
    expect(() => parseRoadIndex(roadIndex({ [field]: value }))).toThrow()
    await expect(verifyRelease(dir)).rejects.toThrow(`잘못된 도로 색인 형식: ${field}`)
  })
  it('rejects an oversized road index and tiles whose worst 25-tile request exceeds 4MiB', async () => {
    await roads({ padding: 'x'.repeat(1024 * 1024) })
    await expect(verifyRelease(dir)).rejects.toThrow('도로 색인 크기 초과')
    const big = 'x'.repeat(200 * 1024)
    const tiles = {}
    for (let i = 0; i < 21; i++) {
      const name = `${i}_0`
      tiles[name] = { edges: 0, nodes: 0, bytes: Buffer.byteLength(big), sha256: createHash('sha256').update(big).digest('hex') }
    }
    await file('data/roads/index.json', JSON.stringify(roadIndex({ tiles })))
    await expect(verifyRelease(dir)).rejects.toThrow('도로 타일 25개 합 상한 초과')
  })
  it('rejects missing tiles, unindexed files, orphaned road files and oversized tiles', async () => {
    await roads()
    await unlink(join(dir, 'data/roads/37_58.json'))
    await expect(verifyRelease(dir)).rejects.toThrow('누락')
    await roads()
    await file('data/roads/1_1.json', tileText)
    await expect(verifyRelease(dir)).rejects.toThrow('색인에 없는 도로 파일')
    await unlink(join(dir, 'data/roads/1_1.json'))
    await expect(verifyRelease(dir, { maxRoadTileBytes: 10 })).rejects.toThrow('도로 타일 크기 초과')
    await unlink(join(dir, 'data/roads/index.json'))
    await expect(verifyRelease(dir)).rejects.toThrow('도로 색인 누락')
  })
})
