import { describe, expect, it } from 'vitest'
import { LINE_COLORS, UNASSIGNED_TRACK_COLOR } from '../config'
import type { Baseline } from './baseline'
import { baselineLineFeatures, baselinePointFeatures, soloScope, scenarioLineFeatures, scenarioPointFeatures, selectedBaselinePointFeature, dimmedOpacity, dimWhenSelected, selectedFilter, trackDirection, trackDirections, trackOwners } from './mapFeatures'
import type { Coordinate, NetworkStatus, RailLine, Scenario, TrackSegment } from '../types'

const eastward: Coordinate[] = [[126.97, 37.55], [126.98, 37.551]]
const track = (id: string, coordinates: Coordinate[] = eastward): TrackSegment => ({ id, geometry: { type: 'LineString', coordinates }, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: '2026-01-01', railway: 'subway', osmWayId: 1 })
const line = (id: string, trackSegmentIds: string[], status: NetworkStatus = 'operating'): RailLine => ({ id, name: id, mode: 'urban', status, geometry: null, geometryQuality: 'unknown', trackSegmentIds, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-09-29', note: '' })
const allVisible = { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }
const scenario: Scenario = { schemaVersion: 1, id: 's', name: 's', updatedAt: '', dataVersion: 'x', routes: [{ id: 'r', name: 'r', geometry: { type: 'LineString', coordinates: [] }, stations: [] }] }
const baseline = (lines: RailLine[], tracks: TrackSegment[]): Baseline => ({ coverage: null, lines, stations: [], tracks, error: null })
const props = (collection: GeoJSON.FeatureCollection, kind: string) => collection.features.filter(feature => feature.properties?.kind === kind).map(feature => feature.properties!)

describe('trackOwners', () => {
  it('lists every line referencing a track in data order, once each', () => {
    const owners = trackOwners([line('a', ['t1', 't1', 't2']), line('b', ['t1'])])
    expect(owners.get('t1')!.map(item => item.id)).toEqual(['a', 'b'])
    expect(owners.get('t2')!.map(item => item.id)).toEqual(['a'])
  })
})

describe('trackDirection', () => {
  it('treats east- or north-heading ways as forward along their dominant axis', () => {
    expect(trackDirection([[126.97, 37.55], [126.98, 37.551]])).toBe(1)
    expect(trackDirection([[126.98, 37.551], [126.97, 37.55]])).toBe(-1)
    expect(trackDirection([[126.97, 37.55], [126.971, 37.56]])).toBe(1)
    expect(trackDirection([[126.971, 37.56], [126.97, 37.55]])).toBe(-1)
  })
})

describe('baselineLineFeatures', () => {
  const data = baseline([line('seoul-metro-1', ['t1', 't2']), line('seoul-metro-4', ['t1'])], [track('t1'), track('t2'), track('t3')])

  it('colours physical tracks with the official colour of the owning line', () => {
    const tracks = props(baselineLineFeatures(data, allVisible), 'track').filter(item => item.id === 't2')
    expect(tracks).toHaveLength(1)
    expect(tracks[0]).toMatchObject({ lineId: 'seoul-metro-1', color: LINE_COLORS['seoul-metro-1'].color, slot: 0, assigned: true })
  })

  it('draws shared tracks side by side with symmetric offsets and one casing', () => {
    const collection = baselineLineFeatures(data, allVisible)
    const shared = props(collection, 'track').filter(item => item.id === 't1')
    expect(shared.map(item => [item.lineId, item.slot])).toEqual([['seoul-metro-1', -0.5], ['seoul-metro-4', 0.5]])
    expect(props(collection, 'casing').filter(item => item.id === 't1')).toEqual([{ kind: 'casing', id: 't1', count: 2 }])
  })

  it('flips offsets on reversed OSM ways so each line keeps the same side', () => {
    const reversed = baseline([line('seoul-metro-1', ['fwd', 'rev']), line('seoul-metro-4', ['fwd', 'rev'])], [track('fwd'), track('rev', [...eastward].reverse())])
    const slots = (id: string) => props(baselineLineFeatures(reversed, allVisible), 'track').filter(item => item.id === id).map(item => [item.lineId, item.slot])
    expect(slots('fwd')).toEqual([['seoul-metro-1', -0.5], ['seoul-metro-4', 0.5]])
    expect(slots('rev')).toEqual([['seoul-metro-1', 0.5], ['seoul-metro-4', -0.5]])
  })

  it('draws tracks without an owning line in dim grey only when operating is visible', () => {
    const on = props(baselineLineFeatures(data, allVisible), 'track').filter(item => item.id === 't3')
    expect(on).toEqual([expect.objectContaining({ color: UNASSIGNED_TRACK_COLOR, assigned: false })])
    expect(props(baselineLineFeatures(data, { ...allVisible, operating: false }), 'track')).toEqual([])
  })

  it('builds selection styling as layer filters and opacity expressions, not as feature data', () => {
    expect(selectedFilter('seoul-metro-4')).toEqual(['==', ['get', 'lineId'], 'seoul-metro-4'])
    expect(dimmedOpacity(1, 0.18, 'seoul-metro-4')).toEqual(['case', ['==', ['get', 'lineId'], 'seoul-metro-4'], 1, 0.18])
    expect(dimmedOpacity(1, 0.18, null)).toBe(1)
    expect(dimWhenSelected(0.5, 0.2, 'x')).toBe(0.2)
    expect(dimWhenSelected(0.5, 0.2, null)).toBe(0.5)
    expect(props(baselineLineFeatures(data, allVisible), 'track').every(item => !('emphasis' in item))).toBe(true)
  })

  it('never matches the selected filter for unassigned tracks when nothing is selected', () => {
    const [, , wanted] = selectedFilter(null) as [string, unknown, string]
    expect(wanted).not.toBe('')
    expect(props(baselineLineFeatures(data, allVisible), 'track').some(item => item.lineId === wanted)).toBe(false)
  })
})

describe('trackDirections (propagation along connected ways)', () => {
  // 북서로 이어지는 두 way: 앞은 남북 성분이 커서 +1, 뒤는 동서 성분이 커서 -1 이 되는 대각선 경계.
  const first: Coordinate[] = [[127.0, 37.0], [126.999, 37.0011]]
  const second: Coordinate[] = [[126.999, 37.0011], [126.9975, 37.0022]]
  const owners = (ids: string[]) => trackOwners([line('a', ids), line('b', ids)])

  it('shows that the local rule alone flips two ways of one continuous diagonal', () => {
    expect(trackDirection(first)).toBe(1)
    expect(trackDirection(second)).toBe(-1)
  })
  it('keeps the same travel sense across the diagonal, whichever way each way was drawn', () => {
    const tracks = [track('t1', first), track('t2', second)]
    expect([...trackDirections(tracks, owners(['t1', 't2'])).values()]).toEqual([1, 1])
    const reversed = [track('t1', first), track('t2', [...second].reverse())]
    expect(trackDirections(reversed, owners(['t1', 't2'])).get('t2')).toBe(-1)
    const backwards = [track('t2', [...second].reverse()), track('t1', first)]
    const result = trackDirections(backwards, owners(['t1', 't2']))
    expect(result.get('t1')).toBe(-result.get('t2')!)
  })
  it('gives shared ways on the diagonal the same side for the same line', () => {
    const data = baseline([line('a', ['t1', 't2']), line('b', ['t1', 't2'])], [track('t1', first), track('t2', second)])
    const slots = (id: string) => props(baselineLineFeatures(data, allVisible), 'track').filter(item => item.id === id).map(item => item.slot)
    expect(slots('t1')).toEqual(slots('t2'))
  })
  it('falls back to the local rule for isolated or unassigned ways', () => {
    const tracks = [track('solo', [[126.98, 37.551], [126.97, 37.55]]), track('orphan', first)]
    const result = trackDirections(tracks, owners(['solo']))
    expect(result.get('solo')).toBe(-1)
    expect(result.has('orphan')).toBe(false)
  })
})

describe('scenario features (separate source from the baseline)', () => {
  it('builds the user virtual route, vertices and stations independently of the baseline', () => {
    const drawn: Scenario = { ...scenario, routes: [{ ...scenario.routes[0], geometry: { type: 'LineString', coordinates: eastward }, stations: [{ id: 'st', name: '새 역 1', coordinate: eastward[0] }] }] }
    expect(props(scenarioLineFeatures(drawn), 'virtual')).toHaveLength(1)
    expect(scenarioPointFeatures(drawn).features.map(feature => feature.properties!.kind)).toEqual(['vertex', 'vertex', 'station'])
    expect(scenarioLineFeatures(scenario).features).toEqual([])
  })
})

describe('baselinePointFeatures', () => {
  it('shows existing stations only for visible lines', () => {
    const data: Baseline = { ...baseline([line('a', [], 'construction')], []), stations: [{ id: 'st', name: '서울', lineIds: ['a'], coordinate: [126.97, 37.55], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }] }
    expect(baselinePointFeatures(data, allVisible).features).toHaveLength(1)
    expect(baselinePointFeatures(data, { ...allVisible, construction: false }).features).toHaveLength(0)
  })

  it('keeps duplicate station names separate by source ID and leaves coordinate-less stations for search', () => {
    const data: Baseline = { ...baseline([line('a', [])], []), stations: [
      { id: 'facility-1', name: '같은 이름', lineIds: ['a'], coordinate: [126.97, 37.55], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
      { id: 'facility-2', name: '같은 이름', lineIds: ['a'], coordinate: [126.98, 37.56], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
      { id: 'facility-3', name: '좌표 없는 역', lineIds: ['a'], coordinate: null, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
    ] }
    expect(baselinePointFeatures(data, allVisible).features.map(feature => feature.properties)).toEqual([
      { kind: 'existing', id: 'facility-1', name: '같은 이름' },
      { kind: 'existing', id: 'facility-2', name: '같은 이름' },
    ])
  })

  it('provides the selected station marker even when its line is hidden', () => {
    const data: Baseline = { ...baseline([line('hidden', [])], []), stations: [
      { id: 'shown-on-selection', name: '선택 역', lineIds: ['hidden'], coordinate: [126.97, 37.55], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
      { id: 'without-coordinate', name: '좌표 없음', lineIds: ['hidden'], coordinate: null, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
    ] }
    expect(baselinePointFeatures(data, { ...allVisible, operating: false }).features).toEqual([])
    expect(selectedBaselinePointFeature(data, 'shown-on-selection').features[0].properties).toEqual({ kind: 'existing', id: 'shown-on-selection', name: '선택 역' })
    expect(selectedBaselinePointFeature(data, 'without-coordinate').features).toEqual([])
    expect(selectedBaselinePointFeature(data, null).features).toEqual([])
  })
})

describe('solo line view (#65)', () => {
  const station = (id: string, lineIds: string[], coordinate: Coordinate | null = eastward[0]) => ({ id, name: id, lineIds, coordinate, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null })
  const data: Baseline = {
    ...baseline([line('seoul-metro-2', ['t1', 't2']), line('seoul-metro-4', ['t1']), line('plan-x', [], 'concept')], [track('t1'), track('t2'), track('t3')]),
    stations: [station('shared', ['seoul-metro-2', 'seoul-metro-4']), station('only-4', ['seoul-metro-4']), station('plan-stop', ['plan-x'])],
  }

  it('keeps only the solo line tracks, drawn as a single centred strand, and drops unassigned tracks', () => {
    const collection = baselineLineFeatures(data, allVisible, 'seoul-metro-2')
    const tracks = props(collection, 'track')
    expect(tracks.map(item => [item.id, item.lineId, item.slot])).toEqual([['t1', 'seoul-metro-2', 0], ['t2', 'seoul-metro-2', 0]])
    expect(tracks.some(item => item.assigned === false)).toBe(false)
    expect(props(collection, 'casing').map(item => [item.id, item.count])).toEqual([['t1', 1], ['t2', 1]])
  })

  it('shows only the solo line stations, including shared stations', () => {
    expect(baselinePointFeatures(data, allVisible, 'seoul-metro-4').features.map(feature => feature.properties!.id)).toEqual(['shared', 'only-4'])
  })

  it('shows the solo line even when its status group is switched off', () => {
    expect(props(baselineLineFeatures(data, { ...allVisible, operating: false }, 'seoul-metro-4'), 'track').map(item => item.id)).toEqual(['t1'])
    expect(baselinePointFeatures(data, { ...allVisible, operating: false }, 'seoul-metro-4').features).toHaveLength(2)
  })

  it('leaves an unmapped line with its stations only', () => {
    expect(baselineLineFeatures(data, allVisible, 'plan-x').features).toEqual([])
    expect(baselinePointFeatures(data, allVisible, 'plan-x').features.map(feature => feature.properties!.id)).toEqual(['plan-stop'])
  })

  it('falls back to the full network for no or unknown solo line without touching the input', () => {
    const before = JSON.stringify(data)
    expect(soloScope(data, allVisible, null)).toBeNull()
    expect(soloScope(data, allVisible, 'missing')).toBeNull()
    expect(baselineLineFeatures(data, allVisible, 'missing')).toEqual(baselineLineFeatures(data, allVisible))
    baselineLineFeatures(data, allVisible, 'seoul-metro-2')
    expect(JSON.stringify(data)).toBe(before)
  })
})
