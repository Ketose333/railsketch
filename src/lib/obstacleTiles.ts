import type { Coordinate, Obstacle } from '../types'
import { isObstacleGeometry, readJson } from './baseline'

export type ObstacleKind = 'waterway' | 'building'
export const OBSTACLE_KINDS: ObstacleKind[] = ['building', 'waterway']
export const OBSTACLE_LABEL: Record<ObstacleKind, string> = { building: '건물', waterway: '하천' }

export type TileIndex = { schemaVersion: 1; kind: ObstacleKind; tileSize: number; origin: Coordinate; clipped: boolean; sourceName: string; sourceUrl: string; sourceDate: string | null; coverageMode?: 'observed-features-only'; tiles: Record<string, { count: number; bytes?: number }> }
export type TileEntry = { state: 'loaded'; items: Obstacle[] } | { state: 'loading' } | { state: 'failed'; message: string }
export type ObstacleSetSnapshot =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; index: TileIndex; tiles: ReadonlyMap<string, TileEntry>; version?: number }
/** 세트가 없으면(아직 요청 전) 자료 없음과 같게 취급한다. */
export type ObstacleSnapshot = Partial<Record<ObstacleKind, ObstacleSetSnapshot>>

export type TileGrid = Pick<TileIndex, 'tileSize' | 'origin'>
export type Segment = [Coordinate, Coordinate]

/** 계약: x = floor((lon - origin[0]) / tileSize), y = floor((lat - origin[1]) / tileSize). */
export function tileKeyOf(grid: TileGrid, point: Coordinate): string {
  return `${Math.floor((point[0] - grid.origin[0]) / grid.tileSize)}_${Math.floor((point[1] - grid.origin[1]) / grid.tileSize)}`
}

/** 타일 키 중심 좌표(경고 위치 표시용). */
export function tileCenter(grid: TileGrid, key: string): Coordinate {
  const [x, y] = key.split('_').map(Number)
  return [grid.origin[0] + (x + 0.5) * grid.tileSize, grid.origin[1] + (y + 0.5) * grid.tileSize]
}

/** 선분이 실제로 지나는 타일 키(열마다 y 범위를 계산하는 정확한 격자 순회). */
export function segmentTileKeys(grid: TileGrid, a: Coordinate, b: Coordinate): string[] {
  const ax = (a[0] - grid.origin[0]) / grid.tileSize, ay = (a[1] - grid.origin[1]) / grid.tileSize
  const bx = (b[0] - grid.origin[0]) / grid.tileSize, by = (b[1] - grid.origin[1]) / grid.tileSize
  if (![ax, ay, bx, by].every(Number.isFinite)) return []
  const low = Math.min(ax, bx), high = Math.max(ax, bx), dx = bx - ax
  const keys: string[] = []
  for (let x = Math.floor(low); x <= Math.floor(high); x++) {
    let ya = ay, yb = by
    if (dx !== 0) {
      const left = Math.max(low, x), right = Math.min(high, x + 1)
      ya = ay + (left - ax) / dx * (by - ay)
      yb = ay + (right - ax) / dx * (by - ay)
    }
    for (let y = Math.floor(Math.min(ya, yb)); y <= Math.floor(Math.max(ya, yb)); y++) keys.push(`${x}_${y}`)
  }
  return keys
}

/** 여러 선분이 지나는 타일 키 집합(중복 제거, 순서 유지). */
export function routeTileKeys(grid: TileGrid, segments: Segment[]): string[] {
  const keys = new Set<string>()
  for (const [a, b] of segments) for (const key of segmentTileKeys(grid, a, b)) keys.add(key)
  return [...keys]
}

/** 주변 여유 타일(편집 중 조금 움직여도 바로 판정되도록 미리 읽는다). */
export function marginKeys(keys: string[], margin = 1): string[] {
  const all = new Set(keys)
  const extra: string[] = []
  for (const key of keys) {
    const [x, y] = key.split('_').map(Number)
    for (let dx = -margin; dx <= margin; dx++) for (let dy = -margin; dy <= margin; dy++) {
      const next = `${x + dx}_${y + dy}`
      if (!all.has(next)) { all.add(next); extra.push(next) }
    }
  }
  return extra
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0

export function parseTileIndex(value: unknown, kind: ObstacleKind): TileIndex {
  if (!isRecord(value)) throw Error('index 형식이 올바르지 않습니다.')
  const { origin, tileSize, tiles } = value
  if (value.schemaVersion !== 1 || value.kind !== kind) throw Error('index 종류나 버전이 다릅니다.')
  if (typeof tileSize !== 'number' || !(tileSize > 0) || !Number.isFinite(tileSize)) throw Error('tileSize가 올바르지 않습니다.')
  if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite)) throw Error('origin이 올바르지 않습니다.')
  if (typeof value.clipped !== 'boolean') throw Error('clipped가 올바르지 않습니다.')
  if (!text(value.sourceName) || !text(value.sourceUrl) || !/^https?:\/\//i.test(value.sourceUrl) || !(typeof value.sourceDate === 'string' || value.sourceDate === null)) throw Error('출처 정보가 올바르지 않습니다.')
  if (!isRecord(tiles)) throw Error('tiles가 올바르지 않습니다.')
  if (value.coverageMode !== undefined && value.coverageMode !== 'observed-features-only') throw Error('coverageMode가 올바르지 않습니다.')
  for (const [key, entry] of Object.entries(tiles)) {
    if (!/^-?\d+_-?\d+$/.test(key) || !isRecord(entry) || !Number.isInteger(entry.count) || (entry.count as number) < 0) throw Error(`tiles.${key} 항목이 올바르지 않습니다.`)
    if (value.coverageMode === 'observed-features-only' && entry.count === 0) throw Error('관측 도형 색인은 빈 타일을 자료 있음으로 표시할 수 없습니다.')
  }
  return value as unknown as TileIndex
}

export function parseTile(value: unknown, kind: ObstacleKind): Obstacle[] {
  if (!Array.isArray(value)) throw Error('타일 형식이 올바르지 않습니다.')
  for (const item of value) if (!isRecord(item) || !text(item.id) || item.kind !== kind || !isObstacleGeometry(item.geometry)) throw Error('타일에 올바르지 않은 도형이 있습니다.')
  return value as Obstacle[]
}

/** 지금 노선이 지나는 타일의 읽기 실패 또는 세트 index 오류가 있는지(이전 노선·여유 타일의 실패는 세지 않는다). */
export function hasTileFailure(snapshot: ObstacleSnapshot, segments: Segment[]): boolean {
  return OBSTACLE_KINDS.some(kind => {
    const set = snapshot[kind]
    if (set?.status === 'error') return true
    return set?.status === 'ready' && routeTileKeys(set.index, segments).some(key => set.tiles.get(key)?.state === 'failed')
  })
}

const messageOf = (error: unknown) => error instanceof Error ? error.message : '알 수 없는 오류'

type SetState = { status: 'loading' | 'error' | 'ready'; message: string; index: TileIndex | null; tiles: Map<string, TileEntry> }
type Job = { kind: ObstacleKind; key: string }

/**
 * 세트별 index 와 타일을 지연 로드·캐시한다. 동시 요청 수를 제한하고, 실패한 타일·index 는
 * 사용자 동작(retryFailed)이 있을 때만 다시 시도한다. 상태 변화는 묶어서(80ms) 알린다.
 */
export class ObstacleTileStore {
  private sets: Record<ObstacleKind, SetState> = { building: this.fresh(), waterway: this.fresh() }
  private queue: Job[] = []
  private active = 0
  private wanted: Segment[] = []
  private listeners = new Set<() => void>()
  private cache: ObstacleSnapshot | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private pending = new Set<Promise<unknown>>()
  private version = 0
  private protect: Record<ObstacleKind, Set<string>> = { building: new Set(), waterway: new Set() }
  private loadedCount: Record<ObstacleKind, number> = { building: 0, waterway: 0 }
  private started = false

  constructor(private load: (path: string) => Promise<unknown> = readJson, private concurrency = 4, private notifyDelay = 80, private maxTiles = 256) {}

  private fresh(): SetState { return { status: 'loading', message: '', index: null, tiles: new Map() } }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }

  getSnapshot = (): ObstacleSnapshot => {
    if (this.cache) return this.cache
    const snapshot: ObstacleSnapshot = {}
    for (const kind of OBSTACLE_KINDS) {
      const set = this.sets[kind]
      snapshot[kind] = set.status === 'ready' && set.index ? { status: 'ready', index: set.index, tiles: set.tiles, version: this.version } : set.status === 'error' ? { status: 'error', message: set.message } : { status: 'loading' }
    }
    return this.cache = snapshot
  }

  private changed() {
    this.cache = null
    this.version++
    if (this.timer) return
    this.timer = setTimeout(() => { this.timer = null; this.listeners.forEach(listener => listener()) }, this.notifyDelay)
  }

  /** 두 세트의 index 를 읽는다. 이미 읽었거나 읽는 중이면 아무것도 하지 않는다. */
  start() {
    if (this.started) return
    this.started = true
    for (const kind of OBSTACLE_KINDS) void this.loadIndex(kind)
  }

  private loadIndex(kind: ObstacleKind) {
    const set = this.sets[kind]
    set.status = 'loading'
    this.changed()
    const job = this.load(`obstacles/${kind}/index.json`).then(value => {
      set.index = parseTileIndex(value, kind)
      set.status = 'ready'
    }).catch(error => {
      set.status = 'error'
      set.message = `${OBSTACLE_LABEL[kind]} 자료를 읽지 못했습니다(${messageOf(error)}). ${kind === 'building' ? '건물 자료가 포함되지 않은 빌드일 수 있습니다.' : ''}`.trim()
    }).then(() => { this.changed(); this.enqueue(false) })
    this.track(job)
    return job
  }

  private track(job: Promise<unknown>) {
    this.pending.add(job)
    void job.then(() => { this.pending.delete(job) })
  }

  /** 지금 필요한 선분이 지나는 타일(과 주변 여유 타일)을 읽도록 요청한다. 이전 대기 요청은 대체한다. */
  request(segments: Segment[], retry = false) {
    this.wanted = segments
    this.enqueue(retry)
  }

  /** 사용자 동작으로 실패한 index·타일을 다시 시도한다. */
  retryFailed() {
    for (const kind of OBSTACLE_KINDS) if (this.sets[kind].status === 'error') { this.sets[kind].index = null; void this.loadIndex(kind) }
    this.enqueue(true)
  }

  private enqueue(retry: boolean) {
    const required: Job[] = [], extra: Job[] = []
    for (const kind of OBSTACLE_KINDS) {
      const set = this.sets[kind]
      if (set.status !== 'ready' || !set.index) continue
      const index = set.index
      const needed = (key: string) => {
        const entry = index.tiles[key]
        const state = set.tiles.get(key)
        return !!entry && entry.count > 0 && (!state || (state.state === 'failed' && retry))
      }
      const keys = routeTileKeys(index, this.wanted)
      const margin = keys.length <= 40 ? marginKeys(keys) : []
      this.protect[kind] = new Set([...keys, ...margin])
      for (const key of this.protect[kind]) { const kept = set.tiles.get(key); if (kept && kept.state !== 'loading') { set.tiles.delete(key); set.tiles.set(key, kept) } }
      for (const key of keys) if (needed(key)) required.push({ kind, key })
      for (const key of margin) if (needed(key)) extra.push({ kind, key })
    }
    this.queue = [...required, ...extra]
    this.pump()
  }

  private pump() {
    while (this.active < this.concurrency && this.queue.length) {
      const { kind, key } = this.queue.shift()!
      const set = this.sets[kind]
      const state = set.tiles.get(key)
      if (state && state.state !== 'failed') continue
      set.tiles.set(key, { state: 'loading' })
      this.active++
      const job = this.load(`obstacles/${kind}/tiles/${key}.json`).then(value => {
        const items = parseTile(value, kind)
        if (items.length !== set.index?.tiles[key]?.count) throw Error('index와 타일의 항목 수가 다릅니다.')
        set.tiles.set(key, { state: 'loaded', items })
        this.loadedCount[kind]++
      }).catch(error => {
        set.tiles.set(key, { state: 'failed', message: messageOf(error) })
      }).then(() => { this.active--; this.evict(kind); this.changed(); this.pump() })
      this.track(job)
    }
  }

  /** 도형 데이터의 캐시 상한을 지킨다. 실패 기록은 재시도할 수 있도록 별도로 보존한다. */
  private evict(kind: ObstacleKind) {
    const set = this.sets[kind]
    if (this.loadedCount[kind] <= this.maxTiles) return
    for (const protectedEntry of [false, true]) {
      for (const [key, entry] of set.tiles) {
        if (this.loadedCount[kind] <= this.maxTiles) return
        if (entry.state === 'loaded' && this.protect[kind].has(key) === protectedEntry) {
          set.tiles.delete(key)
          this.loadedCount[kind]--
        }
      }
    }
  }

  /** 테스트·진단용: 진행 중인 요청이 모두 끝날 때까지 기다린다. */
  async idle() {
    while (this.pending.size) await Promise.all([...this.pending])
  }
}
