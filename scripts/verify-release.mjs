import { verifyRoutingRelease } from './verify-routing-release.mjs'
import { readdir, readFile, lstat } from 'node:fs/promises'
import { resolve, relative, dirname, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const INITIAL_JSON = ['coverage', 'rail-lines', 'stations', 'track-segments'].map(name => `data/${name}.json`)
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.txt', '.svg', '.xml', '.webmanifest', '.csv', '.geojson'])
// Deployment configuration expects these extensions to be served by the static host.
export const EXPECTED_MIME = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' }
// 대문(index)·편집기(editor → /editor)·출처(data-sources → /data-sources) 멀티 페이지(#63).
export const HTML_PAGES = ['index.html', 'editor.html', 'data-sources.html']
const MAP_MODULES = ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl-shared.mjs']
// 서울남산체 부분 집합 WOFF2(#63, docs/audit/fonts.md). 제목용이라 굵기별 상한을 둔다.
export const FONT_FILES = ['fonts/SeoulNamsanB-ksx1001.woff2', 'fonts/SeoulNamsanEB-ksx1001.woff2']
const MAX_FONT_BYTES = 256 * 1024
const PRIVATE = /(?:[A-Z]:[\\/](?:Users|AGENTS)[\\/]|\/(?:home|Users)\/[^/\s"']+\/|github\.com\/Ketose333\/(?:rail-scenario-planner|railsketch)\b)/i
const SECRET = /(?:\b(?:ghp_|gho_|glpat-|sk-)[A-Za-z0-9_-]{20,}|\bAKIA[A-Z0-9]{16}\b|\bAIza[A-Za-z0-9_-]{30,}|-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:password|passwd|secret|token|(?:access|refresh)[_-]?token|api_key|apikey|access_key|private_key)\s*["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']|\bBearer\s+[A-Za-z0-9._-]{20,}|(?:jdbc\x3a|mysql\x3a\/\/|mongodb\x3a\/\/)[^\s"']+)/i

// Keep these checks aligned with parseTileIndex/parseTile and isObstacleGeometry in src/lib.
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.length > 0
const coordinate = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && value[0] >= -180 && value[0] <= 180 && value[1] >= -90 && value[1] <= 90
const line = value => record(value) && value.type === 'LineString' && Array.isArray(value.coordinates) && value.coordinates.length >= 2 && value.coordinates.every(coordinate)
const ring = value => Array.isArray(value) && value.length >= 4 && value.every(coordinate)
const polygon = value => Array.isArray(value) && value.length > 0 && value.every(ring)
const geometry = value => record(value) && (line(value) || value.type === 'Polygon' && polygon(value.coordinates) || value.type === 'MultiPolygon' && Array.isArray(value.coordinates) && value.coordinates.length > 0 && value.coordinates.every(polygon))
const ROAD_SOURCE_SHA256 = '7ca21942bb70064b12fa4b619d1bc123a99223bd3a8a207998691ef9bf0600ff'
const ROAD_TILE_KEY = /^(0|[1-9]\d{0,5})_(0|[1-9]\d{0,5})$/
const SCOPE = JSON.parse(await readFile(new URL('../src/data/coverage-scope.json', import.meta.url), 'utf8'))
// Keep aligned with parseRoadIndex/ROAD_LIMITS in src/lib/roads.ts.
const ROAD_FORMAT = {
  coverageMode: 'observed-features-only', scope: SCOPE,
  bbox: SCOPE.bbox, origin: SCOPE.origin, tileSize: SCOPE.tileSize, coordinateScale: 1000000,
  roadKinds: ['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link'],
  nodeFields: ['id', 'lonE6', 'latE6'], edgeFields: ['wayId', 'segment', 'fromNode', 'toNode', 'kind', 'bridge', 'tunnel', 'layer', 'shape'],
}
const ROAD_MAX_INDEX_BYTES = 1024 * 1024
const ROAD_MAX_REQUEST_TILES = 25
const ROAD_MAX_BODY_BYTES = 4 * 1024 * 1024
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const sources = value => text(value.sourceName) && text(value.sourceUrl) && /^https?:\/\//i.test(value.sourceUrl) && (typeof value.sourceDate === 'string' || value.sourceDate === null)

/** Read-only static bundle checks; does not certify HTTP responses, MIME headers or UI behavior. */
export async function verifyRelease(directory, limits = {}) {
  const root = resolve(directory)
  const maxFiles = limits.maxFiles ?? 20000
  const maxFileBytes = limits.maxFileBytes ?? 25 * 1024 * 1024
  const maxInitialBytes = limits.maxInitialBytes ?? 15 * 1000 * 1000
  const maxTileBytes = limits.maxTileBytes ?? 2 * 1024 * 1024
  const maxRoadTileBytes = limits.maxRoadTileBytes ?? 1024 * 1024
  const files = new Map()
  const fail = message => { throw new Error(message) }
  async function walk(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = resolve(folder, entry.name)
      const name = relative(root, path).split(sep).join('/')
      if (entry.isSymbolicLink()) fail(`심볼릭 링크 금지: ${name}`)
      if (/(?:^|\/)(?:\.env(?:\..*)?|\.git|Functions|functions|id_rsa|id_ed25519|_worker\.js|_routes\.json)(?:\/|$)|\.(?:map|pem|key|p12|pfx)$/i.test(name)) fail(`배포 금지 파일: ${name}`)
      if (entry.isDirectory()) { await walk(path); continue }
      if (!entry.isFile()) fail(`일반 파일이 아님: ${name}`)
      const size = (await lstat(path)).size
      if (size > maxFileBytes) fail(`파일 크기 초과: ${name}`)
      files.set(name, size)
      if (files.size > maxFiles) fail('파일 수 한도 초과')
      if (TEXT.has(extname(name))) {
        const text = await readFile(path, 'utf8')
        if (PRIVATE.test(text) || SECRET.test(text)) fail(`사적 경로 또는 시크릿 의심: ${name} (값 숨김)`)
      }
    }
  }
  await walk(root)
  function requireFile(name) {
    if (!files.has(name) || files.get(name) === 0) fail(`필수 파일 누락 또는 빈 파일: ${name}`)
  }
  for (const name of [...HTML_PAGES, '404.html', 'favicon.svg', ...MAP_MODULES, ...FONT_FILES, ...INITIAL_JSON]) requireFile(name)
  for (const name of FONT_FILES) {
    if (files.get(name) > MAX_FONT_BYTES) fail(`글꼴 크기 초과: ${name}`)
    const head = (await readFile(resolve(root, name))).subarray(0, 4).toString('latin1')
    if (head !== 'wOF2') fail(`WOFF2 형식 아님: ${name}`)
  }
  /** Cloudflare Pages는 /editor 요청에 editor.html을 준다. 확장자 없는 내부 링크는 같은 이름의 .html로 확인한다. */
  const pageFile = rel => {
    if (!rel) return 'index.html'
    if (files.has(rel) || extname(rel)) return rel
    return files.has(`${rel}.html`) ? `${rel}.html` : `${rel}/index.html`
  }
  let initialBytes = 0
  for (const name of INITIAL_JSON) {
    initialBytes += files.get(name)
    JSON.parse(await readFile(resolve(root, name), 'utf8'))
  }
  if (initialBytes > maxInitialBytes) fail('초기 JSON 합계 한도 초과')
  const pageAssets = {}
  for (const htmlName of [...HTML_PAGES, '404.html']) {
    const html = await readFile(resolve(root, htmlName), 'utf8')
    const references = [...html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)].map(match => match[1])
    for (const reference of references) {
      if (/^(?:[a-z]+:|\/\/|#)/i.test(reference)) continue
      const urlPath = decodeURIComponent(reference.split(/[?#]/)[0])
      const path = urlPath.startsWith('/') ? resolve(root, `.${urlPath}`) : resolve(root, dirname(htmlName), urlPath)
      const rel = relative(root, path).split(sep).join('/')
      if (rel.startsWith('../') || rel === '..') fail(`범위 밖 자산: ${htmlName}`)
      requireFile(urlPath.endsWith('/') ? `${rel ? `${rel}/` : ''}index.html` : pageFile(rel))
    }
    if (HTML_PAGES.includes(htmlName)) {
      const assets = references.filter(reference => /\.(?:js|css)(?:[?#]|$)/.test(reference))
      if (!assets.some(reference => /\/assets\/[^/]+-[A-Za-z0-9_-]+\.js$/.test(reference))) fail(`해시 JS 참조 누락: ${htmlName}`)
      if (!assets.some(reference => /\/assets\/[^/]+-[A-Za-z0-9_-]+\.css$/.test(reference))) fail(`해시 CSS 참조 누락: ${htmlName}`)
      pageAssets[htmlName] = assets.map(reference => reference.split(/[?#]/)[0].replace(/^\//, ''))
    }
  }
  // CSS가 가리키는 글꼴 등 절대 경로 자산(url(/...))도 실제로 있어야 한다.
  for (const name of files.keys()) {
    if (!name.startsWith('assets/') || extname(name) !== '.css') continue
    const css = await readFile(resolve(root, name), 'utf8')
    for (const [, ref] of css.matchAll(/url\(\s*["']?(\/[^"')?#]+)/g)) requireFile(ref.slice(1))
  }
  // 대문은 지도 엔진을 읽지 않는다(#63): 대문이 직접 참조하는 JS·CSS에 maplibre가 없어야 한다.
  for (const asset of pageAssets['index.html'] ?? []) {
    if (/maplibregl/i.test(await readFile(resolve(root, asset), 'utf8'))) fail(`대문에 지도 엔진 포함: ${asset}`)
  }
  // 편집기는 로컬 정적 ESM을 읽고, main과 worker는 같은 shared 모듈을 재사용한다.
  let editorHasMap = false
  for (const asset of (pageAssets['editor.html'] ?? []).filter(name => extname(name) === '.js')) {
    if (/\bfrom\s*["']\/maplibre-gl\.mjs["']/.test(await readFile(resolve(root, asset), 'utf8'))) { editorHasMap = true; break }
  }
  if (!editorHasMap) fail('편집기 JS 번들에 지도 엔진 누락')
  for (const name of MAP_MODULES) {
    const module = await readFile(resolve(root, name), 'utf8')
    for (const [, ref] of module.matchAll(/(?:from\s*|import\s*)["'](\.[^"']+\.mjs)["']/g)) requireFile(relative(root, resolve(root, dirname(name), ref)).split(sep).join('/'))
  }
  async function checkTiles(kind, mandatory) {
    const indexName = `data/obstacles/${kind}/index.json`
    const prefix = `data/obstacles/${kind}/`
    if (!files.has(indexName)) {
      if (mandatory || [...files.keys()].some(name => name.startsWith(prefix))) fail(`색인 누락: ${kind}`)
      return '미포함 — 해당 종류 교차 검사 판정 불가'
    }
    const index = JSON.parse(await readFile(resolve(root, indexName), 'utf8'))
    if (!record(index) || index.schemaVersion !== 1 || index.kind !== kind || typeof index.tileSize !== 'number' || !(index.tileSize > 0) || !Number.isFinite(index.tileSize) || !Array.isArray(index.origin) || index.origin.length !== 2 || !index.origin.every(Number.isFinite) || typeof index.clipped !== 'boolean' || !sources(index) || !record(index.tiles)) fail(`잘못된 색인: ${kind}`)
    if (index.coverageMode !== 'observed-features-only' || !same(index.scope, SCOPE) || !same(index.origin, SCOPE.origin) || index.tileSize !== SCOPE.obstacleTileSizes[kind] || index.clipped !== (kind === 'waterway')) fail(`잘못된 색인 범위 또는 격자: ${kind}`)
    for (const [key, tile] of Object.entries(index.tiles)) {
      if (!/^-?\d+_-?\d+$/.test(key) || !record(tile) || !Number.isInteger(tile.count) || tile.count < 0) fail(`잘못된 타일 항목: ${kind}`)
      if (index.coverageMode === 'observed-features-only' && tile.count === 0) fail(`관측 자료 없는 빈 타일: ${kind}`)
      if (tile.count === 0) continue
      const name = `${prefix}tiles/${key}.json`
      requireFile(name)
      if (files.get(name) > maxTileBytes) fail(`타일 크기 초과: ${name}`)
      const rows = JSON.parse(await readFile(resolve(root, name), 'utf8'))
      if (!Array.isArray(rows) || rows.length !== tile.count || rows.some(row => !record(row) || row.kind !== kind || !text(row.id) || !geometry(row.geometry))) fail(`타일 내용 불일치: ${name}`)
    }
    return `포함 — ${Object.keys(index.tiles).length}개 색인 항목, 참조 파일 확인`
  }
  /** 도로 참고 자료(#59)는 선택 포함: 색인이 있으면 모든 타일의 존재·크기·SHA-256·항목 수를 확인하고, 색인 밖 파일을 거부한다. */
  async function checkRoads() {
    const prefix = 'data/roads/'
    const indexName = `${prefix}index.json`
    const names = [...files.keys()].filter(name => name.startsWith(prefix))
    if (!files.has(indexName)) {
      if (names.length) fail('도로 색인 누락')
      return '미포함 — 도로 따라가기 사용 불가(편집기는 동작)'
    }
    if (files.get(indexName) > ROAD_MAX_INDEX_BYTES) fail('도로 색인 크기 초과')
    const index = JSON.parse(await readFile(resolve(root, indexName), 'utf8'))
    if (!record(index) || index.schemaVersion !== 1 || index.kind !== 'road-reference' || index.sourceSha256 !== ROAD_SOURCE_SHA256 || index.license !== 'ODbL-1.0' || !text(index.sourceName) || !/^https:\/\//.test(index.sourceUrl ?? '') || typeof index.sourceDate !== 'string' || !record(index.tiles)) fail('잘못된 도로 색인')
    for (const [field, expected] of Object.entries(ROAD_FORMAT)) if (!same(index[field], expected)) fail(`잘못된 도로 색인 형식: ${field}`)
    // 런타임 요청 상한(25타일)으로 가장 큰 타일들을 받아도 응답 본문 합 상한(4MiB) 안에 들어야 한다.
    const largest = Object.values(index.tiles).map(meta => record(meta) && Number.isInteger(meta.bytes) ? meta.bytes : 0).sort((a, b) => b - a).slice(0, ROAD_MAX_REQUEST_TILES)
    if (largest.reduce((sum, value) => sum + value, 0) >= ROAD_MAX_BODY_BYTES) fail('도로 타일 25개 합 상한 초과')
    const expected = new Set([indexName])
    let bytes = 0
    for (const [key, meta] of Object.entries(index.tiles)) {
      if (!ROAD_TILE_KEY.test(key) || !record(meta) || !Number.isInteger(meta.bytes) || meta.bytes <= 0 || !Number.isInteger(meta.edges) || !Number.isInteger(meta.nodes) || !/^[0-9a-f]{64}$/.test(meta.sha256 ?? '')) fail(`잘못된 도로 타일 항목: ${key}`)
      const name = `${prefix}${key}.json`
      expected.add(name)
      requireFile(name)
      if (files.get(name) !== meta.bytes) fail(`도로 타일 크기 불일치: ${name}`)
      if (meta.bytes > maxRoadTileBytes) fail(`도로 타일 크기 초과: ${name}`)
      const data = await readFile(resolve(root, name))
      if (createHash('sha256').update(data).digest('hex') !== meta.sha256) fail(`도로 타일 해시 불일치: ${name}`)
      const tile = JSON.parse(data.toString('utf8'))
      if (!record(tile) || tile.schemaVersion !== 1 || tile.tile !== key || !Array.isArray(tile.nodes) || !Array.isArray(tile.edges) || tile.nodes.length !== meta.nodes || tile.edges.length !== meta.edges) fail(`도로 타일 내용 불일치: ${name}`)
      bytes += meta.bytes
    }
    const extra = names.find(name => !expected.has(name))
    if (extra) fail(`색인에 없는 도로 파일: ${extra}`)
    return `포함 — 타일 ${expected.size - 1}개 크기·SHA-256 확인, 합계 ${bytes} bytes`
  }
  requireFile('data/routing-network.json')
  if (files.get('data/routing-network.json') > 8 * 1024 * 1024) fail('운행 연결 자료 크기 초과')
  const routingFiles = await Promise.all(['routing-network', 'rail-lines', 'stations', 'track-segments', 'coverage'].map(async name => JSON.parse(await readFile(resolve(root, `data/${name}.json`), 'utf8'))))
  const routing = verifyRoutingRelease(...routingFiles)
  const waterway = await checkTiles('waterway', true)
  const building = await checkTiles('building', false)
  const roads = await checkRoads()
  const fonts = FONT_FILES.map(name => `${name} ${files.get(name)} bytes`)
  return { fileCount: files.size, initialBytes, pages: [...HTML_PAGES], fonts, waterway, building, roads, routing, expectedMime: EXPECTED_MIME, limitation: '정적 생성물 검사입니다. HTTP 상태·MIME 헤더·브라우저 동작은 별도 확인해야 합니다.' }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { console.log('Release verification PASS', JSON.stringify(await verifyRelease(process.argv[2] ?? 'dist'), null, 2)) }
  catch (error) { console.error('Release verification FAIL:', error.message); process.exitCode = 1 }
}
