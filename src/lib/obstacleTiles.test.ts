import { describe, expect, it } from 'vitest'
import { blankScenario } from './scenario'
import { getWarnings } from './warnings'
import { hasTileFailure, marginKeys, ObstacleTileStore, parseTile, parseTileIndex, routeTileKeys, segmentTileKeys, tileKeyOf, type Segment, type TileIndex } from './obstacleTiles'

const grid = { tileSize: 0.02, origin: [126, 36.5] as [number, number] }
const index = (kind: 'waterway' | 'building', tiles: TileIndex['tiles'], clipped = kind === 'waterway'): TileIndex => ({ schemaVersion: 1, kind, ...grid, clipped, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: null, tiles })
const item = (kind: 'waterway' | 'building', id: string) => ({ id, kind, geometry: { type: 'LineString', coordinates: [[127, 37], [127.001, 37.001]] } })
const wait = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))

describe('tile keys', () => {
  it('follows the contract formula including negative offsets', () => {
    expect(tileKeyOf(grid, [127, 37])).toBe('50_25')
    expect(tileKeyOf(grid, [126.019, 36.5])).toBe('0_0')
    expect(tileKeyOf(grid, [125.99, 36.49])).toBe('-1_-1')
  })
  it('lists the tiles a diagonal segment really crosses, not its whole bounding box', () => {
    const keys = segmentTileKeys(grid, [126.001, 36.501], [126.099, 36.599])
    expect(keys).toContain('0_0')
    expect(keys).toContain('4_4')
    expect(keys).not.toContain('4_0')
    expect(keys).not.toContain('0_4')
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('handles vertical and single-tile segments and deduplicates shared tiles', () => {
    expect(segmentTileKeys(grid, [126.005, 36.501], [126.005, 36.55])).toEqual(['0_0', '0_1', '0_2'])
    const segments: Segment[] = [[[126.001, 36.501], [126.005, 36.505]], [[126.005, 36.505], [126.012, 36.512]]]
    expect(routeTileKeys(grid, segments)).toEqual(['0_0'])
  })
  it('adds only the surrounding ring as margin', () => {
    const extra = marginKeys(['5_5'])
    expect(extra).toHaveLength(8)
    expect(extra).not.toContain('5_5')
  })
})

describe('index and tile validation', () => {
  it('rejects a wrong kind, malformed tile keys, and bad sources', () => {
    expect(() => parseTileIndex(index('building', {}), 'waterway')).toThrow()
    expect(() => parseTileIndex(index('waterway', { bad: { count: 1 } }), 'waterway')).toThrow()
    expect(() => parseTileIndex({ ...index('waterway', {}), sourceUrl: 'javascript:1' }, 'waterway')).toThrow()
    expect(parseTileIndex(index('waterway', { '1_2': { count: 0 } }), 'waterway').tiles['1_2'].count).toBe(0)
  })
  it('rejects tiles with another kind or an invalid geometry', () => {
    expect(() => parseTile([item('building', 'a')], 'waterway')).toThrow()
    expect(() => parseTile([{ id: 'a', kind: 'waterway', geometry: { type: 'LineString', coordinates: [[1, 2]] } }], 'waterway')).toThrow()
    expect(parseTile([item('waterway', 'a')], 'waterway')).toHaveLength(1)
  })
  it('keeps feature-absent tiles unindexed instead of declaring no obstacles', () => {
    const observed = { ...index('waterway', { '1_2': { count: 1, bytes: 100 } }), coverageMode: 'observed-features-only' }
    expect(parseTileIndex(observed, 'waterway').tiles['2_2']).toBeUndefined()
    expect(() => parseTileIndex({ ...observed, tiles: { '1_2': { count: 0 } } }, 'waterway')).toThrow('빈 타일')
  })
})

describe('ObstacleTileStore', () => {
  const files = (map: Record<string, unknown>, log: string[] = []) => async (path: string) => {
    log.push(path)
    if (!(path in map)) throw Error(`${path}: HTTP 404`)
    return map[path]
  }
  const near: Segment[] = [[[126.001, 36.501], [126.003, 36.503]]]

  it('fetches only the needed tiles that the index lists and skips missing or empty ones', async () => {
    const log: string[] = []
    const store = new ObstacleTileStore(files({
      'obstacles/waterway/index.json': index('waterway', { '0_0': { count: 1 }, '0_1': { count: 0 }, '9_9': { count: 1 } }),
      'obstacles/building/index.json': index('building', { '0_0': { count: 1 } }),
      'obstacles/waterway/tiles/0_0.json': [item('waterway', 'w1')],
      'obstacles/building/tiles/0_0.json': [item('building', 'b1')],
    }, log), 4, 0)
    store.start()
    await store.idle()
    store.request(near)
    await store.idle()
    expect(log.filter(path => path.includes('/tiles/')).sort()).toEqual(['obstacles/building/tiles/0_0.json', 'obstacles/waterway/tiles/0_0.json'])
    const snapshot = store.getSnapshot()
    expect(snapshot.waterway?.status === 'ready' && snapshot.waterway.tiles.get('0_0')?.state).toBe('loaded')
    expect(snapshot.waterway?.status === 'ready' && snapshot.waterway.tiles.has('0_1')).toBe(false)
  })

  it('reports a set whose index failed while the other set stays usable', async () => {
    const store = new ObstacleTileStore(files({ 'obstacles/waterway/index.json': index('waterway', {}) }), 4, 0)
    store.start()
    await store.idle()
    const snapshot = store.getSnapshot()
    expect(snapshot.waterway?.status).toBe('ready')
    expect(snapshot.building?.status).toBe('error')
    expect(snapshot.building?.status === 'error' && snapshot.building.message).toContain('건물')
  })

  it('limits concurrent tile requests', async () => {
    let running = 0, peak = 0
    const tiles = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`${i}_0`, { count: 1 }]))
    const store = new ObstacleTileStore(async path => {
      if (path.endsWith('index.json')) return path.includes('waterway') ? index('waterway', tiles) : index('building', {})
      running++; peak = Math.max(peak, running)
      await wait(5)
      running--
      return [item('waterway', path)]
    }, 3, 0)
    store.start()
    await store.idle()
    store.request([[[126.001, 36.501], [126.239, 36.501]]])
    await store.idle()
    expect(peak).toBe(3)
    const snapshot = store.getSnapshot()
    expect(snapshot.waterway?.status === 'ready' && [...snapshot.waterway.tiles.values()].filter(entry => entry.state === 'loaded')).toHaveLength(12)
  })

  it('retries a failed tile only on an explicit user action', async () => {
    let fail = true
    const log: string[] = []
    const store = new ObstacleTileStore(async path => {
      log.push(path)
      if (path.endsWith('waterway/index.json')) return index('waterway', { '0_0': { count: 1 } })
      if (path.endsWith('building/index.json')) return index('building', {})
      if (fail) throw Error('HTTP 500')
      return [item('waterway', 'w')]
    }, 4, 0)
    store.start()
    await store.idle()
    store.request(near)
    await store.idle()
    const stateOf = () => { const set = store.getSnapshot().waterway; return set?.status === 'ready' ? set.tiles.get('0_0')?.state : undefined }
    expect(stateOf()).toBe('failed')
    store.request(near)
    await store.idle()
    expect(log.filter(path => path.includes('/tiles/'))).toHaveLength(1)
    fail = false
    store.retryFailed()
    await store.idle()
    expect(stateOf()).toBe('loaded')
  })

  it('marks a malformed tile as failed instead of trusting it', async () => {
    const store = new ObstacleTileStore(files({
      'obstacles/waterway/index.json': index('waterway', { '0_0': { count: 1 } }),
      'obstacles/building/index.json': index('building', {}),
      'obstacles/waterway/tiles/0_0.json': [{ id: 'x', kind: 'waterway', geometry: { type: 'Point' } }],
    }), 4, 0)
    store.start()
    await store.idle()
    store.request(near)
    await store.idle()
    const set = store.getSnapshot().waterway
    expect(set?.status === 'ready' && set.tiles.get('0_0')?.state).toBe('failed')
  })
  it('rejects a tile whose item count disagrees with the index and retries it explicitly', async () => {
    let count = 1
    const store = new ObstacleTileStore(async path => {
      if (path.endsWith('waterway/index.json')) return index('waterway', { '0_0': { count: 2 } })
      if (path.endsWith('building/index.json')) return index('building', {})
      return Array.from({ length: count }, (_, i) => item('waterway', `w${i}`))
    }, 4, 0)
    store.start()
    await store.idle()
    store.request(near)
    await store.idle()
    const stateOf = () => { const set = store.getSnapshot().waterway; return set?.status === 'ready' ? set.tiles.get('0_0') : undefined }
    expect(stateOf()?.state).toBe('failed')
    expect(hasTileFailure(store.getSnapshot(), near)).toBe(true)
    count = 2
    store.retryFailed()
    await store.idle()
    expect(stateOf()?.state).toBe('loaded')
    expect(hasTileFailure(store.getSnapshot(), near)).toBe(false)
  })

  const at = (x: number): Segment[] => [[[126.001 + x * 0.02, 36.501], [126.003 + x * 0.02, 36.503]]]
  const fileStore = (log: string[], max: number) => new ObstacleTileStore(async path => {
    log.push(path)
    if (path.endsWith('waterway/index.json')) return index('waterway', { '0_0': { count: 1 }, '10_0': { count: 1 }, '20_0': { count: 1 } })
    if (path.endsWith('building/index.json')) return index('building', {})
    return [item('waterway', path)]
  }, 4, 0, max)

  it('evicts old unneeded tiles beyond the cap, then reloads them when needed again (undetermined meanwhile)', async () => {
    const log: string[] = []
    const store = fileStore(log, 2)
    store.start()
    await store.idle()
    for (const x of [0, 10, 20]) { store.request(at(x)); await store.idle() }
    const tilesOf = () => { const set = store.getSnapshot().waterway; return set?.status === 'ready' ? set.tiles : new Map() }
    expect([...tilesOf().keys()].sort()).toEqual(['10_0', '20_0'])
    const scenario = blankScenario('t')
    scenario.routes[0].geometry.coordinates = at(0)[0]
    const before = getWarnings(scenario, [], store.getSnapshot(), true)
    expect(before.find(w => w.id.startsWith('waterway-tiles-'))?.evidence).toContain('아직 읽지 못함 1개')
    store.request(at(0))
    await store.idle()
    expect(log.filter(path => path.endsWith('tiles/0_0.json'))).toHaveLength(2)
    expect(tilesOf().get('0_0')?.state).toBe('loaded')
  })
  it('evicts current route tiles when the route exceeds the cache cap and leaves them undetermined', async () => {
    const store = fileStore([], 1)
    store.start()
    await store.idle()
    store.request([[[126.001, 36.501], [126.401, 36.501]]])
    await store.idle()
    const set = store.getSnapshot().waterway
    expect(set?.status === 'ready' && [...set.tiles.keys()]).toEqual(['20_0'])
    const scenario = blankScenario('t')
    scenario.routes[0].geometry.coordinates = [[126.001, 36.501], [126.401, 36.501]]
    expect(getWarnings(scenario, [], store.getSnapshot(), true).find(w => w.id.startsWith('waterway-tiles-'))?.evidence).toContain('아직 읽지 못함')
  })
  it('keeps at most 256 settled tiles when a single route requests more than 256', async () => {
    const tiles = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`${i}_0`, { count: 1 }]))
    const store = new ObstacleTileStore(async path => {
      if (path.endsWith('waterway/index.json')) return index('waterway', tiles)
      if (path.endsWith('building/index.json')) return index('building', {})
      return [item('waterway', path)]
    }, 4, 0, 256)
    store.start()
    await store.idle()
    store.request([[[126.001, 36.501], [131.999, 36.501]]])
    await store.idle()
    const set = store.getSnapshot().waterway
    expect(set?.status === 'ready' && set.tiles.size).toBe(256)
    expect(set?.status === 'ready' && set.tiles.has('0_0')).toBe(false)
  })
  it('keeps an early failure actionable after more than 256 later tiles are loaded', async () => {
    const tiles = Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`${i}_0`, { count: 1 }]))
    let fail = true
    const store = new ObstacleTileStore(async path => {
      if (path.endsWith('waterway/index.json')) return index('waterway', tiles)
      if (path.endsWith('building/index.json')) return index('building', {})
      if (path.endsWith('waterway/tiles/0_0.json') && fail) throw Error('HTTP 500')
      return [item('waterway', path)]
    }, 4, 0, 256)
    store.start()
    await store.idle()
    store.request([[[126.001, 36.501], [132.019, 36.501]]])
    await store.idle()
    const set = store.getSnapshot().waterway
    expect(set?.status === 'ready' && set.tiles.get('0_0')?.state).toBe('failed')
    expect(set?.status === 'ready' && [...set.tiles.values()].filter(entry => entry.state === 'loaded')).toHaveLength(256)
    expect(hasTileFailure(store.getSnapshot(), at(0))).toBe(true)
    store.request(at(0))
    fail = false
    store.retryFailed()
    await store.idle()
    const retried = store.getSnapshot().waterway
    expect(retried?.status === 'ready' && retried.tiles.get('0_0')?.state).toBe('loaded')
  })
  it('hands out a new snapshot only when something changed and shares the tile map', async () => {
    const store = fileStore([], 8)
    store.start()
    await store.idle()
    const first = store.getSnapshot()
    expect(store.getSnapshot()).toBe(first)
    store.request(at(0))
    await store.idle()
    const second = store.getSnapshot()
    expect(second).not.toBe(first)
    const a = second.waterway, b = store.getSnapshot().waterway
    expect(a === b && a?.status === 'ready' && a.version).toBeGreaterThan(0)
  })
  it('shows the retry only for failures on the current route or a failed index', async () => {
    let fail = true
    const store = new ObstacleTileStore(async path => {
      if (path.endsWith('waterway/index.json')) return index('waterway', { '0_0': { count: 1 }, '10_0': { count: 1 } })
      if (path.endsWith('building/index.json')) return index('building', {})
      if (fail) throw Error('HTTP 500')
      return [item('waterway', path)]
    }, 4, 0)
    store.start()
    await store.idle()
    store.request(at(0))
    await store.idle()
    expect(hasTileFailure(store.getSnapshot(), at(0))).toBe(true)
    expect(hasTileFailure(store.getSnapshot(), at(10))).toBe(false)
    fail = false
    store.retryFailed()
    await store.idle()
    expect(hasTileFailure(store.getSnapshot(), at(0))).toBe(false)
    const broken = new ObstacleTileStore(async () => { throw Error('HTTP 404') }, 4, 0)
    broken.start()
    await broken.idle()
    expect(hasTileFailure(broken.getSnapshot(), [])).toBe(true)
  })
  it('reports a loading status right after retrying a failed index', async () => {
    let fail = true
    const store = new ObstacleTileStore(async path => {
      if (fail) throw Error('HTTP 404')
      return path.includes('waterway') ? index('waterway', {}) : index('building', {})
    }, 4, 0)
    store.start()
    await store.idle()
    expect(store.getSnapshot().building?.status).toBe('error')
    fail = false
    store.retryFailed()
    expect(store.getSnapshot().building?.status).toBe('loading')
    await store.idle()
    expect(store.getSnapshot().building?.status).toBe('ready')
  })
})
