import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import scope from '../data/coverage-scope.json'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { bboxTileKeys, buildRoadGraph, edgeSlice, findRoadPath, isRoadAbort, parseRoadIndex, parseRoadTile, projectToRoad, readBody, RoadRouteError, RoadTileStore, ROAD_KINDS, ROAD_LIMITS, ROAD_SOURCE_SHA256, ROAD_BBOX, ROAD_ORIGIN, ROAD_TILE_SIZE, selectionBbox, shortestRoadPath, simplifyPath, type RoadEdgeRow, type RoadIndex, type RoadLimits, type RoadTile } from './roads'
import type { Coordinate } from '../types'

const E6 = 1_000_000
type FixtureNode = [number, number, number]
const node = (id: number, lon: number, lat: number): FixtureNode => [id, Math.round(lon * E6), Math.round(lat * E6)]
const edge = (way: number, segment: number, from: number, to: number, shape: number[] = []): RoadEdgeRow => [way, segment, from, to, 0, 0, 0, 0, shape]
const sha = (text: string) => createHash('sha256').update(text).digest('hex')

/** 타일 키별 nodes/edges 로 색인·타일 본문을 만든다(실제 생성기와 같은 compact 형식). */
function fixture(tiles: Record<string, { nodes: FixtureNode[]; edges: RoadEdgeRow[] }>, tileSize = ROAD_TILE_SIZE) {
  const bodies: Record<string, string> = {}
  const metas: RoadIndex['tiles'] = {}
  for (const [key, tile] of Object.entries(tiles)) {
    const text = JSON.stringify({ schemaVersion: 1, tile: key, nodes: tile.nodes, edges: tile.edges }) + '\n'
    bodies[key] = text
    metas[key] = { edges: tile.edges.length, nodes: tile.nodes.length, bytes: new TextEncoder().encode(text).byteLength, sha256: sha(text) }
  }
  const index = { schemaVersion: 1, kind: 'road-reference', coverageMode: 'observed-features-only', scope, bbox: ROAD_BBOX, origin: ROAD_ORIGIN, tileSize, sourceName: 'OSM', sourceUrl: 'https://download.geofabrik.de/asia/south-korea.html', sourceDate: '2026-09-28', sourceSha256: ROAD_SOURCE_SHA256, license: 'ODbL-1.0', roadKinds: [...ROAD_KINDS], nodeFields: ['id', 'lonE6', 'latE6'], edgeFields: ['wayId', 'segment', 'fromNode', 'toNode', 'kind', 'bridge', 'tunnel', 'layer', 'shape'], coordinateScale: E6, tiles: metas }
  return { index, bodies }
}
function server(files: Record<string, string>, log: string[] = []) {
  return async (url: string): Promise<Response> => {
    log.push(url)
    const name = url.replace('/data/roads/', '')
    return name in files ? new Response(files[name], { status: 200 }) : new Response('missing', { status: 404 })
  }
}
const files = (fx: ReturnType<typeof fixture>) => ({ 'index.json': JSON.stringify(fx.index), ...Object.fromEntries(Object.entries(fx.bodies).map(([key, text]) => [`${key}.json`, text])) })
const limits = (overrides: Partial<RoadLimits> = {}): RoadLimits => ({ ...ROAD_LIMITS, ...overrides })
const signal = () => new AbortController().signal

// 전국 격자 (37,58), origin 124.24/32.32, 0.08°.
// 사다리: 1-2-3 아래 도로, 4-5-6 위 도로, 1-4·3-6 연결. 2-5 는 다리(공유 노드 없음, 별도 노드 7·8).
const ladder = () => fixture({
  '37_58': {
    nodes: [node(1, 127.250, 37.030), node(2, 127.260, 37.030), node(3, 127.270, 37.030), node(4, 127.250, 37.040), node(5, 127.260, 37.040), node(6, 127.270, 37.040), node(7, 127.2605, 37.025), node(8, 127.2605, 37.045)],
    edges: [edge(10, 0, 1, 2), edge(10, 1, 2, 3, [5000, 0]), edge(20, 0, 4, 5), edge(20, 1, 5, 6), edge(30, 0, 1, 4), edge(40, 0, 3, 6), edge(50, 0, 7, 8)],
  },
})

describe('road index and tile parsing', () => {
  it('accepts the compact generator format and rejects unpinned or unsupported indexes', () => {
    const { index, bodies } = ladder()
    expect(() => parseRoadIndex(index)).not.toThrow()
    expect(() => parseRoadIndex({ ...index, sourceSha256: '0'.repeat(64) })).toThrow('원천')
    expect(() => parseRoadIndex({ ...index, roadKinds: ['motorway'] })).toThrow('형식')
    expect(() => parseRoadIndex({ ...index, tiles: { '../x': index.tiles['37_58'] } })).toThrow()
    expect(() => parseRoadIndex({ ...index, tiles: { '-1_3': index.tiles['37_58'] } })).toThrow()
    const meta = index.tiles['37_58']
    const tile = JSON.parse(bodies['37_58'])
    expect(parseRoadTile(tile, '37_58', meta).edges).toHaveLength(7)
    expect(() => parseRoadTile(tile, '37_59', meta)).toThrow()
    expect(() => parseRoadTile({ ...tile, edges: [[10, 0, 1, 999, 0, 0, 0, 0, []], ...tile.edges.slice(1)] }, '37_58', meta)).toThrow('도로 구간')
    expect(() => parseRoadTile({ ...tile, nodes: [[2 ** 53, 0, 0], ...tile.nodes.slice(1)] }, '37_58', meta)).toThrow('노드')
    expect(() => parseRoadTile({ ...tile, edges: [[10, 0, 1, 2, 0, 0, 0, 0, [1]], ...tile.edges.slice(1)] }, '37_58', meta)).toThrow()
  })
})

describe('road tile store limits', () => {
  it('loads only on demand and verifies size and SHA-256 of every tile', async () => {
    const fx = ladder()
    const log: string[] = []
    const store = new RoadTileStore(server(files(fx), log), '/data/roads/')
    expect(log).toEqual([])
    const index = await store.loadIndex(signal())
    await store.loadTiles(index, ['37_58'], signal())
    expect(log).toEqual(['/data/roads/index.json', '/data/roads/37_58.json'])
    await store.loadTiles(index, ['37_58'], signal())
    expect(log).toHaveLength(2)
    const tampered = new RoadTileStore(server({ ...files(fx), '37_58.json': fx.bodies['37_58'].replace('127250000', '127250001') }), '/data/roads/')
    await expect(tampered.loadTiles(await tampered.loadIndex(signal()), ['37_58'], signal())).rejects.toThrow('해시')
  })

  it('caps the summed response body without trusting headers', async () => {
    const fx = ladder()
    const body = new ReadableStream<Uint8Array>({ start(controller) { for (let i = 0; i < 10; i++) controller.enqueue(new Uint8Array(1000)); controller.close() } })
    const response = new Response(body, { headers: { 'content-length': '10' } })
    await expect(readBody(response, 5000, '본문 상한')).rejects.toThrow('본문 상한')
    const store = new RoadTileStore(server(files(fx)), '/data/roads/', limits({ maxBodyBytes: 100 }))
    await expect(store.loadTiles(await store.loadIndex(signal()), ['37_58'], signal())).rejects.toThrow('4MiB')
  })

  it('rejects more than 25 tiles per request', async () => {
    const fx = ladder()
    const store = new RoadTileStore(server(files(fx)), '/data/roads/')
    const keys = Array.from({ length: 26 }, (_, i) => `${i}_0`)
    await expect(store.loadTiles(await store.loadIndex(signal()), keys, signal())).rejects.toThrow('25')
  })

  it('times out after the limit and reports cancellation separately', async () => {
    const hang = (_url: string, init: { signal: AbortSignal }) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(Error('aborted'), { name: 'AbortError' }))))
    const slow = new RoadTileStore(hang, '/data/roads/', limits({ timeoutMs: 20 }))
    await expect(slow.loadIndex(signal())).rejects.toThrow('10초')
    const controller = new AbortController()
    const cancelled = new RoadTileStore(hang, '/data/roads/')
    const pending = cancelled.loadIndex(controller.signal)
    controller.abort()
    const error = await pending.catch(value => value)
    expect(isRoadAbort(error, controller.signal)).toBe(true)
  })

  it('keeps the parsed tile cache bounded', async () => {
    const tiles: Record<string, { nodes: FixtureNode[]; edges: RoadEdgeRow[] }> = {}
    for (let x = 0; x < 5; x++) tiles[`${30 + x}_13`] = { nodes: [node(x * 2 + 1, 127.2 + x * 0.04, 37.03), node(x * 2 + 2, 127.21 + x * 0.04, 37.03)], edges: [edge(x + 1, 0, x * 2 + 1, x * 2 + 2)] }
    const fx = fixture(tiles)
    const store = new RoadTileStore(server(files(fx)), '/data/roads/', limits({ cacheTiles: 2 }))
    const index = await store.loadIndex(signal())
    await store.loadTiles(index, Object.keys(tiles), signal())
    expect(store.cachedTiles).toBe(2)
  })
})

describe('road limits under concurrency and malformed indexes (P2-1·P3)', () => {
  const MiB = 1024 * 1024
  /** pull 방식 스트림: 실제로 읽힌 바이트만 센다. */
  function bigStream(total: number, counter: { pulled: number }, chunk = 64 * 1024) {
    let sent = 0
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= total) { controller.close(); return }
        const size = Math.min(chunk, total - sent)
        sent += size
        counter.pulled += size
        controller.enqueue(new Uint8Array(size))
      },
    }, { highWaterMark: 0 })
  }

  it('shares one byte budget across concurrent reads and stops the moment it is exceeded', async () => {
    const counter = { pulled: 0 }
    const budget = { remaining: 4 * MiB }
    const reads = Array.from({ length: 4 }, () => readBody(new Response(bigStream(3 * MiB, counter)), 3 * MiB, '합계 상한', budget))
    const results = await Promise.allSettled(reads)
    expect(results.some(result => result.status === 'rejected' && String(result.reason.message).includes('합계 상한'))).toBe(true)
    expect(counter.pulled).toBeLessThan(4 * MiB + 4 * 64 * 1024 + 1)
  })

  it('reserves index bytes before fetching: 3MiB x 4 tiles fails without downloading', async () => {
    const tiles: Record<string, { nodes: FixtureNode[]; edges: RoadEdgeRow[] }> = {}
    for (let x = 0; x < 4; x++) tiles[`${30 + x}_13`] = { nodes: [node(x * 2 + 1, 127.2 + x * 0.04, 37.03), node(x * 2 + 2, 127.21 + x * 0.04, 37.03)], edges: [edge(x + 1, 0, x * 2 + 1, x * 2 + 2)] }
    const fx = fixture(tiles)
    for (const meta of Object.values(fx.index.tiles)) meta.bytes = 3 * MiB
    const log: string[] = []
    const store = new RoadTileStore(server(files(fx), log), '/data/roads/')
    const index = await store.loadIndex(signal())
    await expect(store.loadTiles(index, Object.keys(tiles), signal())).rejects.toThrow('4MiB')
    expect(log).toEqual(['/data/roads/index.json'])
  })

  it('stops a tile response as soon as it exceeds its indexed size, even if headers lie', async () => {
    const fx = ladder()
    const counter = { pulled: 0 }
    const store = new RoadTileStore(async url => url.endsWith('index.json') ? new Response(JSON.stringify(fx.index)) : new Response(bigStream(3 * MiB, counter), { headers: { 'content-length': '10' } }), '/data/roads/')
    await expect(store.loadTiles(await store.loadIndex(signal()), ['37_58'], signal())).rejects.toThrow('크기가 색인과 다릅니다')
    expect(counter.pulled).toBeLessThan(fx.index.tiles['37_58'].bytes + 64 * 1024 + 1)
  })

  it('aborts the remaining tile requests after the first failure', async () => {
    const tiles: Record<string, { nodes: FixtureNode[]; edges: RoadEdgeRow[] }> = {}
    for (let x = 0; x < 3; x++) tiles[`${30 + x}_13`] = { nodes: [node(x * 2 + 1, 127.2 + x * 0.04, 37.03), node(x * 2 + 2, 127.21 + x * 0.04, 37.03)], edges: [edge(x + 1, 0, x * 2 + 1, x * 2 + 2)] }
    const fx = fixture(tiles)
    const pending: AbortSignal[] = []
    const store = new RoadTileStore(async (url, init) => {
      if (url.endsWith('index.json')) return new Response(JSON.stringify(fx.index))
      if (url.endsWith('30_13.json')) { await new Promise(resolve => setTimeout(resolve, 5)); return new Response('gone', { status: 404 }) }
      pending.push(init.signal)
      return new Promise<Response>((_resolve, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(Error('aborted'), { name: 'AbortError' }))))
    }, '/data/roads/')
    await expect(store.loadTiles(await store.loadIndex(signal()), Object.keys(tiles), signal())).rejects.toThrow('HTTP 404')
    expect(pending).toHaveLength(2)
    expect(pending.every(item => item.aborted)).toBe(true)
  })

  it('rejects indexes whose grid differs from the generator', () => {
    const { index } = ladder()
    expect(() => parseRoadIndex({ ...index, tileSize: 0.000001 })).toThrow('격자')
    expect(() => parseRoadIndex({ ...index, tileSize: 0.02 })).toThrow('격자')
    expect(() => parseRoadIndex({ ...index, origin: [0, 0] })).toThrow('격자')
    expect(() => parseRoadIndex({ ...index, bbox: [-180, -90, 180, 90] })).toThrow('격자')
  })

  it('caps the number of grid cells before iterating and the raw path size before simplifying', async () => {
    expect(() => bboxTileKeys({ origin: [126, 36.5], tileSize: 0.04, tiles: {} }, [126.1, 36.7, 127.9, 38.3])).toThrow('격자')
    expect(() => bboxTileKeys({ origin: [126, 36.5], tileSize: 1e-9, tiles: {} }, [126.1, 36.7, 126.2, 36.8])).toThrow('격자')
    const store = new RoadTileStore(server(files(ladder())), '/data/roads/')
    await expect(findRoadPath(store, [127.2501, 37.0302], [127.2699, 37.0398], signal(), () => {}, limits({ maxRawPathPoints: 2 }))).rejects.toThrow('점이 너무 많습니다')
  })
})

describe('road graph and routing', () => {
  const metric = { x: 6371000 * Math.PI / 180 * Math.cos(37.035 * Math.PI / 180), y: 6371000 * Math.PI / 180 }
  const tiles = (fx: ReturnType<typeof fixture>): RoadTile[] => Object.keys(fx.bodies).map(key => parseRoadTile(JSON.parse(fx.bodies[key]), key, fx.index.tiles[key]))

  it('deduplicates edges copied into several tiles by way/segment id and enforces graph limits', () => {
    const tile = tiles(ladder())[0]
    const graph = buildRoadGraph([tile, tile], metric)
    expect(graph.edges).toHaveLength(7)
    expect(graph.nodes.size).toBe(8)
    expect(() => buildRoadGraph([tile], metric, { maxNodes: 3, maxEdges: 100 })).toThrow('노드 상한')
    expect(() => buildRoadGraph([tile], metric, { maxNodes: 100, maxEdges: 3 })).toThrow('구간 상한')
  })

  it('follows shared nodes, never jumps across an unconnected bridge, and keeps anchors exact', async () => {
    const fx = ladder()
    const store = new RoadTileStore(server(files(fx)), '/data/roads/')
    const a: Coordinate = [127.2501, 37.0302], b: Coordinate = [127.2699, 37.0398]
    const phases: string[] = []
    const path = await findRoadPath(store, a, b, signal(), phase => phases.push(phase))
    expect(phases).toEqual(['index', 'tiles', 'search'])
    expect(path[0]).toEqual(a)
    expect(path[path.length - 1]).toEqual(b)
    // 다리(127.2605) 위를 지나지 않고 아래/위 도로와 연결로를 따라간다.
    expect(path.every(point => Math.abs(point[0] - 127.2605) > 1e-6 || point[1] === 37.03 || point[1] === 37.04)).toBe(true)
    expect(path.some(point => point[0] === 127.25 || point[0] === 127.27)).toBe(true)
  })

  it('uses the direct sub-path when both anchors project onto the same edge', async () => {
    const graph = buildRoadGraph(tiles(ladder()), metric)
    const start = projectToRoad(graph, [127.2612, 37.0301], metric)!, end = projectToRoad(graph, [127.2688, 37.0299], metric)!
    expect(start.edge).toBe(end.edge)
    const path = await shortestRoadPath(graph, start, end, selectionBbox([127.2612, 37.0301], [127.2688, 37.0299]), signal())
    expect(path!.every(point => point[1] === 37.03)).toBe(true)
    expect(path![0][0]).toBeCloseTo(127.2612, 9)
    expect(path!.at(-1)![0]).toBeCloseTo(127.2688, 9)
    expect(edgeSlice(graph.edges[start.edge], end.offset, start.offset)[0][0]).toBeCloseTo(127.2688, 9)
  })

  it('fails without changing anything for disconnected graphs, far anchors, bbox detours and search limits', async () => {
    const fx = ladder()
    const store = new RoadTileStore(server(files(fx)), '/data/roads/')
    // 다리(7-8)에서 아래 도로로: 공유 노드가 없어 단절.
    await expect(findRoadPath(store, [127.2605, 37.0255], [127.2501, 37.0301], signal())).rejects.toThrow('이어진 경로')
    await expect(findRoadPath(store, [127.2501, 37.0302], [127.2550, 37.0352], signal(), () => {}, limits({ snapMetres: 100 }))).rejects.toThrow('100m')
    // 기본 탐색 반경은 300m다(#114 곡선 안내선).
    expect(ROAD_LIMITS.snapMetres).toBe(300)
    await expect(findRoadPath(store, [127.2501, 37.0302], [127.2501, 37.0302], signal())).rejects.toThrow('같은 위치')
    await expect(findRoadPath(store, [121, 37], [121.01, 37], signal())).rejects.toThrow('범위')
    await expect(findRoadPath(store, [127, 39], [127.01, 39], signal())).rejects.toThrow('범위')
    // 여유 0 이면 위쪽 우회(1-4-5-6-3)가 선택 영역 밖이라 탐색하지 않는다.
    const rebuilt = buildRoadGraph([{ nodes: JSON.parse(fx.bodies['37_58']).nodes, edges: JSON.parse(fx.bodies['37_58']).edges.filter((row: RoadEdgeRow) => !(row[0] === 10 && row[1] === 1)) }], metric)
    const s = projectToRoad(rebuilt, [127.2501, 37.03], metric)!, e = projectToRoad(rebuilt, [127.2699, 37.03], metric)!
    expect(await shortestRoadPath(rebuilt, s, e, selectionBbox([127.2501, 37.03], [127.2699, 37.03], 0.005), signal())).toBeNull()
    expect(await shortestRoadPath(rebuilt, s, e, selectionBbox([127.2501, 37.03], [127.2699, 37.03], 0.01), signal())).not.toBeNull()
    await expect(shortestRoadPath(rebuilt, s, e, selectionBbox([127.2501, 37.03], [127.2699, 37.03]), signal(), { maxExpansions: 1, maxQueue: 100, yieldEvery: 1000 })).rejects.toThrow('탐색 상한')
    await expect(shortestRoadPath(rebuilt, s, e, selectionBbox([127.2501, 37.03], [127.2699, 37.03]), signal(), { maxExpansions: 100, maxQueue: 0, yieldEvery: 1000 })).rejects.toThrow('대기열')
  })

  it('yields to the event loop so a running search can be cancelled', async () => {
    const graph = buildRoadGraph(tiles(ladder()), metric)
    const s = projectToRoad(graph, [127.2501, 37.0302], metric)!, e = projectToRoad(graph, [127.2699, 37.0398], metric)!
    const controller = new AbortController()
    const run = shortestRoadPath(graph, s, e, selectionBbox([127.25, 37.03], [127.27, 37.04]), controller.signal, { maxExpansions: 100, maxQueue: 100, yieldEvery: 1 })
    controller.abort()
    await expect(run).rejects.toBeInstanceOf(RoadRouteError)
  })

  it('simplifies with the sampler flatness tolerance and keeps both ends', () => {
    const points: Coordinate[] = [[127, 37], [127.0005, 37.000001], [127.001, 37], [127.001, 37.001]]
    const simplified = simplifyPath(points, metric)
    expect(simplified).toEqual([[127, 37], [127.001, 37], [127.001, 37.001]])
  })

  it('selects only existing tiles overlapping the selection bbox with margin', () => {
    const keys = bboxTileKeys({ origin: [126, 36.5], tileSize: 0.04, tiles: { '31_13': { edges: 1, nodes: 2, bytes: 1, sha256: '' }, '32_13': { edges: 1, nodes: 2, bytes: 1, sha256: '' } } }, selectionBbox([127.275, 37.03], [127.278, 37.03]))
    expect(keys).toEqual(['31_13', '32_13'])
  })
})

describe('committed road data', () => {
  const root = resolve(__dirname, '../../public/data/roads')
  const disk = async (url: string) => {
    try { return new Response(await readFile(resolve(root, url.replace('/data/roads/', '')))) } catch { return new Response('missing', { status: 404 }) }
  }

  it('routes between two Seoul anchors on the real graph within all limits', async () => {
    const store = new RoadTileStore(disk, '/data/roads/')
    // 서울시청 앞 → 광화문 부근(세종대로).
    const a: Coordinate = [126.97795, 37.56620], b: Coordinate = [126.97690, 37.57420]
    const path = await findRoadPath(store, a, b, signal())
    expect(path[0]).toEqual(a)
    expect(path.at(-1)).toEqual(b)
    expect(path.length).toBeGreaterThan(2)
    expect(path.length).toBeLessThan(2000)
    const index = await store.loadIndex(signal())
    expect(index.tileSize).toBe(ROAD_TILE_SIZE)
    // 가장 큰 타일 25개를 한 번에 받아도 응답 본문 합 상한(4MiB) 안에 든다.
    const largest = Object.values(index.tiles).map(tile => tile.bytes).sort((x, y) => y - x).slice(0, ROAD_LIMITS.maxTiles)
    expect(largest.reduce((sum, bytes) => sum + bytes, 0)).toBeLessThan(ROAD_LIMITS.maxBodyBytes)
  })
  it.each([[129.075, 35.18], [126.53, 33.5]])('accepts actual source road anchors beyond 300km near %j', async (lon, lat) => {
    const store = new RoadTileStore(disk, '/data/roads/')
    const index = await store.loadIndex(signal())
    const key = `${Math.floor((lon - index.origin[0]) / index.tileSize)}_${Math.floor((lat - index.origin[1]) / index.tileSize)}`
    const tile = (await store.loadTiles(index, [key], signal()))[0]
    const nodes = new Map(tile.nodes.map(n => [n[0], [n[1] / E6, n[2] / E6] as Coordinate]))
    const edge = tile.edges.find(e => e[2] !== e[3] && JSON.stringify(nodes.get(e[2])) !== JSON.stringify(nodes.get(e[3])))!
    expect(edge).toBeDefined()
    const a = nodes.get(edge[2])!, b = nodes.get(edge[3])!
    const path = await findRoadPath(store, a, b, signal())
    expect(path[0]).toEqual(a); expect(path.at(-1)).toEqual(b)
  })
})
