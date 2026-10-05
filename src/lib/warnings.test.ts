import { describe, it, expect } from 'vitest'
import { blankScenario, parseScenario } from './scenario'
import { getWarnings, MAX_SCAN, MAX_SHOWN } from './warnings'
import type { ObstacleKind, ObstacleSnapshot, TileEntry, TileIndex } from './obstacleTiles'
import type { Coverage, Obstacle, TrackSegment } from '../types'

const NONE: ObstacleSnapshot = {}
const tileIndex = (kind: ObstacleKind, tiles: TileIndex['tiles'], clipped = kind === 'waterway'): TileIndex => ({ schemaVersion: 1, kind, tileSize: 0.02, origin: [126, 36.5], clipped, sourceName: '테스트', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', tiles })
const ready = (kind: ObstacleKind, tiles: Record<string, TileEntry | { count: number }>): ObstacleSnapshot => ({ [kind]: { status: 'ready', index: tileIndex(kind, Object.fromEntries(Object.entries(tiles).map(([key, value]) => [key, { count: 'count' in value ? value.count : 1 }]))), tiles: new Map(Object.entries(tiles).filter((entry): entry is [string, TileEntry] => 'state' in entry[1])) } })
const loaded = (...items: Obstacle[]): TileEntry => ({ state: 'loaded', items })
const box = (id: string, kind: ObstacleKind, x0: number, y0: number, x1: number, y1: number): Obstacle => ({ id, kind, geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] } })

it('marks interior source gaps unknown and skips crossing checks for the whole affected segment', () => {
  const scenario = blankScenario('scope-gap')
  scenario.routes[0].geometry.coordinates = [[126.1, 36.5], [126.9, 36.5]]
  const coverage: Coverage = { schemaVersion: 1, regionId: 'south-korea', label: '전국', bbox: [126, 36, 127, 37], asOf: '2026-10-05', completeness: 'draft', reviewedSources: [], sourceBoundary: { sourceUrl: 'https://example.org', retrievedAt: '2026-10-05', sourceSha256: 'a'.repeat(64), geometry: { type: 'MultiPolygon', coordinates: [[[[126, 36], [127, 36], [127, 37], [126, 37], [126, 36]], [[126.4, 36.4], [126.6, 36.4], [126.6, 36.6], [126.4, 36.6], [126.4, 36.4]]]] } } }
  const tracks: TrackSegment[] = [{ id: 'in-gap', railway: 'rail', osmWayId: 1, geometry: { type: 'LineString', coordinates: [[126.5, 36.2], [126.5, 36.8]] }, sourceName: 'test', sourceUrl: 'https://example.org', sourceDate: '2026-10-05' }]
  const warnings = getWarnings(scenario, tracks, NONE, true, coverage)
  expect(warnings.some(warning => warning.id.startsWith('outside-segments-') && warning.severity === 'unknown')).toBe(true)
  expect(warnings.some(warning => warning.type === 'planar_crossing')).toBe(false)
})

describe('scenario import', () => {
  it('rejects invalid coordinates and oversized arrays', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[200, 37]]
    expect(() => parseScenario(scenario)).toThrow()
    scenario.routes[0].geometry.coordinates = Array.from({ length: 2001 }, () => [127, 37])
    expect(() => parseScenario(scenario)).toThrow()
  })
  it('accepts a valid empty route', () => expect(parseScenario(blankScenario('test')).routes).toHaveLength(1))
  it('rejects zero routes and duplicate route ids before the editor renders', () => {
    const empty = blankScenario('test')
    empty.routes = []
    expect(() => parseScenario(empty)).toThrow('1개 이상')
    const multiple = blankScenario('test')
    multiple.routes.push(structuredClone(multiple.routes[0]))
    expect(() => parseScenario(multiple)).toThrow('중복된 노선 ID')
  })
  it('rejects malformed route and station arrays', () => {
    const scenario = blankScenario('test')
    const route = scenario.routes[0]
    route.geometry.coordinates = [[127, 91]]
    expect(() => parseScenario(scenario)).toThrow('좌표')
    route.geometry.coordinates = [[127, 37]]
    route.stations = [{ id: 's', name: '역', coordinate: [127, NaN] }]
    expect(() => parseScenario(scenario)).toThrow('역 정보')
    ;(route as unknown as { stations: unknown }).stations = {}
    expect(() => parseScenario(scenario)).toThrow('좌표')
  })
})

describe('geometry warnings', () => {
  it('marks a sharp direction change and absent obstacle data separately', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127, 37], [127.001, 37], [127.001, 37.001]]
    const warnings = getWarnings(scenario, [], NONE, true)
    expect(warnings.some(w => w.type === 'sharp_turn')).toBe(true)
    expect(warnings.some(w => w.type === 'insufficient_data')).toBe(true)
  })
  it('reports a planar intersection without claiming physical collision', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127, 37], [127.002, 37]]
    const line: TrackSegment = { id: 'line', geometry: { type: 'LineString', coordinates: [[127.001, 36.999], [127.001, 37.001]] }, sourceName: '테스트', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: '1' }
    const warning = getWarnings(scenario, [line], NONE, true).find(w => w.type === 'planar_crossing')
    expect(warning?.evidence).toContain('실제 충돌은 판정할 수 없습니다')
  })
  it('flags a drawn line that enters a building footprint', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[126.999, 37], [127.001, 37]]
    const warning = getWarnings(scenario, [], ready('building', { '49_25': { count: 0 }, '50_25': loaded(box('building', 'building', 127, 36.999, 127.002, 37.001)) }), true).find(w => w.id.includes('obstacle-'))
    expect(warning?.message).toContain('건물')
    expect(warning?.evidence).toContain('실제 간섭은 판정할 수 없습니다')
  })
  it('groups nearby physical track intersections while retaining source IDs', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127, 37], [127.002, 37]]
    const first: TrackSegment = { id: 'one', geometry: { type: 'LineString', coordinates: [[127.001, 36.999], [127.001, 37.001]] }, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: '101' }
    const second: TrackSegment = { ...first, id: 'two', osmWayId: '102', geometry: { type: 'LineString', coordinates: [[127.00105, 36.999], [127.00105, 37.001]] } }
    const warnings = getWarnings(scenario, [first, second], NONE, true).filter(w => w.type === 'planar_crossing')
    expect(warnings).toHaveLength(1)
    expect(warnings[0].evidence).toContain('101, 102')
  })
  it('stops collecting track crossings at the scan limit inside one long segment', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127, 37], [127.2, 37]]
    const tracks: TrackSegment[] = Array.from({ length: MAX_SCAN + 100 }, (_, i) => {
      const x = 127.0002 + i * 0.0003
      return { id: `track-${i}`, geometry: { type: 'LineString', coordinates: [[x, 36.999], [x, 37.001]] }, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: i }
    })
    const warnings = getWarnings(scenario, tracks, NONE, true)
    expect(warnings.filter(w => w.id.startsWith('cross-') && !w.id.startsWith('cross-more'))).toHaveLength(MAX_SHOWN)
    expect(warnings.find(w => w.id.startsWith('cross-more'))?.message).toContain(`외 ${MAX_SCAN - MAX_SHOWN}건 이상`)
  })
  it('reports endpoint-to-interior contact but ignores a shared endpoint', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127, 37], [127.002, 37]]
    const base: TrackSegment = { id: 'track', geometry: { type: 'LineString', coordinates: [[127.001, 37], [127.001, 37.001]] }, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: '1' }
    expect(getWarnings(scenario, [base], NONE, true).filter(w => w.id.startsWith('cross-'))).toHaveLength(1)
    const shared = { ...base, geometry: { type: 'LineString' as const, coordinates: [[127, 37] as [number, number], [127, 37.001] as [number, number]] } }
    expect(getWarnings(scenario, [shared], NONE, true).filter(w => w.id.startsWith('cross-'))).toHaveLength(0)
    const near = { ...base, geometry: { type: 'LineString' as const, coordinates: [[127.000001, 36.999] as [number, number], [127.000001, 37.001] as [number, number]] } }
    expect(getWarnings(scenario, [near], NONE, true).filter(w => w.id.startsWith('cross-'))).toHaveLength(1)
  })
  it('marks out-of-pilot geometry unknown and skips its intersections', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127.02, 37.005], [127.03, 37.005]]
    scenario.routes[0].stations.push({ id: 'outside', name: '범위 밖 역', coordinate: [127.02, 37.005] })
    const track: TrackSegment = { id: 'track', geometry: { type: 'LineString', coordinates: [[127.025, 37.001], [127.025, 37.009]] }, sourceName: '테스트', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: '1' }
    const warnings = getWarnings(scenario, [track], NONE, true, [127, 37, 127.01, 37.01])
    expect(warnings.some(warning => warning.id.startsWith('outside-') && warning.severity === 'unknown')).toBe(true)
    expect(warnings.some(warning => warning.type === 'planar_crossing')).toBe(false)
  })
  it('skips a segment crossing the pilot boundary', () => {
    const scenario = blankScenario('test')
    scenario.routes[0].geometry.coordinates = [[127.005, 37.005], [127.02, 37.005]]
    const track: TrackSegment = { id: 'track', geometry: { type: 'LineString', coordinates: [[127.008, 37.001], [127.008, 37.009]] }, sourceName: '테스트', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: '1' }
    const warnings = getWarnings(scenario, [track], NONE, true, [127, 37, 127.01, 37.01])
    expect(warnings.some(warning => warning.type === 'planar_crossing')).toBe(false)
    expect(warnings.some(warning => warning.id.startsWith('outside-'))).toBe(true)
  })
})

describe('obstacle tile warnings', () => {
  const route = (coordinates: [number, number][]) => { const scenario = blankScenario('test'); scenario.routes[0].geometry.coordinates = coordinates; return scenario }
  const across = route([[126.999, 37], [127.001, 37]])
  const building = box('b1', 'building', 126.9995, 36.9995, 127.0005, 37.0005)
  const message = (warnings: ReturnType<typeof getWarnings>, id: string) => warnings.find(w => w.id.startsWith(id))

  it('reports a building shared by two tiles only once', () => {
    const warnings = getWarnings(across, [], ready('building', { '49_25': loaded(building), '50_25': loaded(building) }), true)
    expect(warnings.filter(w => w.id.startsWith('obstacle-'))).toHaveLength(1)
    expect(message(warnings, 'building-tiles-')).toBeUndefined()
  })
  it('treats a confirmed-empty tile as checked but an unlisted tile as missing data', () => {
    const empty = getWarnings(across, [], ready('building', { '49_25': { count: 0 }, '50_25': { count: 0 } }), true)
    expect(message(empty, 'building-tiles-')).toBeUndefined()
    expect(message(empty, 'buildings-unavailable')).toBeUndefined()
    const missing = getWarnings(across, [], ready('building', { '49_25': { count: 0 } }), true)
    const warning = message(missing, 'building-tiles-')
    expect(warning?.severity).toBe('unknown')
    expect(warning?.evidence).toBe('')
    expect(warning?.message).toContain('건물')
  })
  it('marks listed tiles that are not loaded or failed as undetermined and still checks loaded ones', () => {
    const warnings = getWarnings(across, [], ready('building', { '49_25': loaded(building), '50_25': { state: 'failed', message: 'HTTP 500' } }), true)
    expect(message(warnings, 'building-tiles-')).toMatchObject({ message: '건물 자료를 읽지 못했습니다.', evidence: '' })
    expect(warnings.some(w => w.id.startsWith('obstacle-'))).toBe(true)
    const pending = getWarnings(across, [], ready('building', { '49_25': { count: 3 }, '50_25': { count: 0 } }), true)
    expect(message(pending, 'building-tiles-')?.evidence).toBe('')
  })
  it('does not flag tiles the route never enters', () => {
    const warnings = getWarnings(across, [], ready('building', { '49_25': { count: 0 }, '50_25': { count: 0 }, '60_60': { count: 4 } }), true)
    expect(message(warnings, 'building-tiles-')).toBeUndefined()
  })
  it('makes a whole kind undetermined with the cause when its index failed', () => {
    const snapshot: ObstacleSnapshot = { building: { status: 'error', message: '건물 자료를 읽지 못했습니다(HTTP 404). 건물 자료가 포함되지 않은 빌드일 수 있습니다.' }, ...ready('waterway', { '49_25': { count: 0 }, '50_25': { count: 0 } }) }
    const warnings = getWarnings(across, [], snapshot, true)
    expect(message(warnings, 'buildings-unavailable')).toMatchObject({ message: '건물 자료를 읽지 못했습니다.', evidence: '' })
    expect(message(warnings, 'waterways-unavailable')).toBeUndefined()
  })
  it('caps listed obstacle warnings and states how many were left out', () => {
    const scenario = route([[126.9, 37], [127.1, 37]])
    const many = Array.from({ length: MAX_SHOWN + 20 }, (_, i) => box(`b${i}`, 'building', 127 + i * 0.0002, 36.9999, 127 + i * 0.0002 + 0.0001, 37.0001))
    const tiles: Record<string, TileEntry | { count: number }> = {}
    for (let x = 45; x <= 55; x++) tiles[`${x}_25`] = x === 50 ? loaded(...many) : { count: 0 }
    const warnings = getWarnings(scenario, [], ready('building', tiles), true)
    expect(warnings.filter(w => w.id.startsWith('obstacle-') && !w.id.startsWith('obstacle-more'))).toHaveLength(MAX_SHOWN)
    expect(message(warnings, 'obstacle-more-')?.message).toContain('외 20건')
  })
  it('finds the same track crossings through the grid index in a large network', () => {
    const scenario = route([[127, 37], [127.02, 37]])
    const tracks: TrackSegment[] = Array.from({ length: 3000 }, (_, i) => ({ id: `t${i}`, geometry: { type: 'LineString', coordinates: [[126.5 + i * 0.0002, 37.1], [126.5 + i * 0.0002, 37.101]] }, sourceName: 'OSM', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: i }))
    tracks.push({ ...tracks[0], id: 'hit', osmWayId: 'hit', geometry: { type: 'LineString', coordinates: [[127.01, 36.999], [127.01, 37.001]] } })
    const crossings = getWarnings(scenario, tracks, NONE, true).filter(w => w.id.startsWith('cross-'))
    expect(crossings).toHaveLength(1)
    expect(crossings[0].evidence).toContain('hit')
  })
})
