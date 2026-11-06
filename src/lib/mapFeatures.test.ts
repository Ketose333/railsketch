import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { LINE_COLORS, UNASSIGNED_TRACK_COLOR } from '../config'
import type { Baseline } from './baseline'
import { baselineLineFeatures, baselinePointFeatures, buildStationTrackSpatialIndex, nearestStationTrackPoint, STATION_TRACK_DISPLAY_LIMIT_METERS, stationTrackCandidates, soloScope, scenarioLineFeatures, scenarioPointFeatures, selectedBaselinePointFeature, dimmedOpacity, dimWhenSelected, selectedFilter, trackDirection, trackDirections, trackOwners } from './mapFeatures'
import type { Coordinate, NetworkStatus, RailLine, Scenario, TrackSegment } from '../types'

const eastward: Coordinate[] = [[126.97, 37.55], [126.98, 37.551]]
const track = (id: string, coordinates: Coordinate[] = eastward): TrackSegment => ({ id, geometry: { type: 'LineString', coordinates }, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: '2026-01-01', railway: 'subway', osmWayId: 1 })
const line = (id: string, trackSegmentIds: string[], status: NetworkStatus = 'operating'): RailLine => ({ id, name: id, mode: 'urban', status, geometry: null, geometryQuality: 'unknown', trackSegmentIds, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-09-29', note: '' })
const allVisible = { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }
const scenario: Scenario = { schemaVersion: 1, id: 's', name: 's', updatedAt: '', dataVersion: 'x', routes: [{ id: 'r', name: 'r', geometry: { type: 'LineString', coordinates: [] }, stations: [] }] }
const baseline = (lines: RailLine[], tracks: TrackSegment[]): Baseline => ({ coverage: null, lines, stations: [], tracks, error: null })
const props = (collection: GeoJSON.FeatureCollection, kind: string) => collection.features.filter(feature => feature.properties?.kind === kind).map(feature => feature.properties!)
const sourceStations = JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as Baseline['stations']
const sourceLines = JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[]
const sourceTracks = JSON.parse(readFileSync(new URL('../../public/data/track-segments.json', import.meta.url), 'utf8')) as TrackSegment[]
function exhaustiveProjection(station: Baseline['stations'][number], tracks: TrackSegment[]): Coordinate {
  const [sx, sy] = station.coordinate!, cos = Math.cos(sy * Math.PI / 180)
  let best = { distance: Infinity, coordinate: station.coordinate! }
  for (const track of tracks) for (let i = 1; i < track.geometry.coordinates.length; i++) {
    const a = track.geometry.coordinates[i - 1], b = track.geometry.coordinates[i]
    const ax = (a[0] - sx) * cos * 111_320, ay = (a[1] - sy) * 111_320
    const bx = (b[0] - sx) * cos * 111_320, by = (b[1] - sy) * 111_320
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy
    const t = length2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2)) : 0
    const distance = Math.hypot(ax + t * dx, ay + t * dy)
    if (distance < best.distance) best = { distance, coordinate: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] }
  }
  return best.coordinate
}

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

  it('renders the Gyeongui facility and both passenger lines in one unified color', () => {
    const lineIds = ['korail-gyeongui-jungang-main', 'korail-gyeongui-line', 'korail-gyeongui-seoul-branch']
    const lines = sourceLines
      .filter(item => lineIds.includes(item.id))
      .map(item => ({ ...item, trackSegmentIds: item.trackSegmentIds?.slice(0, 1) }))
    const trackIds = new Set(lines.flatMap(item => item.trackSegmentIds ?? []))
    const tracks = sourceTracks.filter(item => trackIds.has(item.id))
    const rendered = props(baselineLineFeatures(baseline(lines, tracks), allVisible), 'track')

    expect(new Set(rendered.map(item => item.lineId))).toEqual(new Set(lineIds))
    expect(new Set(rendered.map(item => item.color))).toEqual(new Set([LINE_COLORS['korail-gyeongui-jungang-main'].color]))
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
  it('reuses the spatial index across map and inspector consumers while baseline arrays stay stable', () => {
    expect(buildStationTrackSpatialIndex(sourceLines, sourceTracks)).toBe(buildStationTrackSpatialIndex(sourceLines, sourceTracks))
  })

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
      { kind: 'existing', id: 'facility-1', name: '같은 이름', displayAdjusted: false, displayOffsetMeters: 0, sourceCoordinate: [126.97, 37.55] },
      { kind: 'existing', id: 'facility-2', name: '같은 이름', displayAdjusted: false, displayOffsetMeters: 0, sourceCoordinate: [126.98, 37.56] },
    ])
  })

  it.each([
    ['인천공항1터미널', 'kr15041331-arex-airport-railroad-인천공항1터미널', 'arex-airport-railroad', 'osm-way-94974945-0'],
    ['공항화물청사', 'kr15041331-arex-airport-railroad-공항화물청사', 'arex-airport-railroad', 'osm-way-590256568-0'],
    ['가정중앙시장 (인천2호선)', 'kr15083751-incheon-metro-2-가정중앙시장', 'incheon-metro-2', 'osm-way-1054178848-0'],
  ])('projects %s onto its actual owned OSM track and preserves the official source coordinate', (label, stationId, lineId, trackId) => {
    const station = sourceStations.find(item => item.id === stationId)!
    const officialLine = sourceLines.find(item => item.id === lineId)!
    const physicalTracks = sourceTracks.filter(item => officialLine.trackSegmentIds?.includes(item.id))
    expect(officialLine.trackSegmentIds).toContain(trackId)
    const data: Baseline = { ...baseline([officialLine], physicalTracks), stations: [station] }
    const feature = baselinePointFeatures(data, allVisible).features[0]
    expect(feature.properties?.name).toBe(station.name)
    expect(feature.properties).toMatchObject({ displayAdjusted: true, sourceCoordinate: station.coordinate })
    expect(feature.properties?.displayOffsetMeters).toBeGreaterThan(0)
    expect(feature.properties?.displayOffsetMeters).toBeLessThan(STATION_TRACK_DISPLAY_LIMIT_METERS)
    if (feature.geometry.type !== 'Point') throw new Error('기준망 역 표시는 Point여야 합니다.')
    expect(feature.geometry.coordinates).not.toEqual(station.coordinate)
    expect(feature.geometry.coordinates).toEqual(exhaustiveProjection(station, physicalTracks))
    expect(station.coordinate).toEqual(feature.properties?.sourceCoordinate)
    expect(label).not.toBe('')
  })

  it('keeps the source point when no owned track exists or its nearest track is beyond 325m', () => {
    const source: Coordinate = [126.97, 37.55]
    const station = { id: 'st', name: '검증 역', lineIds: ['a'], coordinate: source, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }
    const noLineTrack = baseline([line('a', [])], [track('unowned')])
    const distant = baseline([line('a', ['far'])], [track('far', [[126.97, 37.554], [126.98, 37.554]])])
    for (const data of [noLineTrack, distant]) {
      const feature = baselinePointFeatures({ ...data, stations: [station] }, allVisible).features[0]
      expect(feature.geometry).toMatchObject({ type: 'Point', coordinates: source })
      expect(feature.properties).toMatchObject({ displayAdjusted: false, sourceCoordinate: source })
    }
  })

  it('projects Wangil within 325m and checks every nationwide source station against its owned tracks', () => {
    const wangil = sourceStations.find(station => station.name === '왕길' && station.lineIds.includes('incheon-metro-2'))!
    expect(wangil.coordinate).toEqual([126.642284, 37.592191])
    const feature = baselinePointFeatures({ ...baseline(sourceLines, sourceTracks), stations: sourceStations }, allVisible).features.find(item => item.properties?.id === wangil.id)!
    expect(feature.properties).toMatchObject({ displayAdjusted: true, sourceCoordinate: [126.642284, 37.592191] })
    expect(feature.properties?.displayOffsetMeters).toBeGreaterThanOrEqual(300)
    expect(feature.properties?.displayOffsetMeters).toBeLessThan(STATION_TRACK_DISPLAY_LIMIT_METERS)
    const nearest = exhaustiveProjection(wangil, sourceLines.filter(item => wangil.lineIds.includes(item.id)).flatMap(item => item.trackSegmentIds ?? []).map(id => sourceTracks.find(track => track.id === id)!).filter(Boolean))
    const nearestDistance = Math.hypot((nearest[0] - wangil.coordinate![0]) * Math.cos(wangil.coordinate![1] * Math.PI / 180) * 111_320, (nearest[1] - wangil.coordinate![1]) * 111_320)
    expect(nearestDistance).toBeGreaterThan(300)
    expect(feature.geometry).toMatchObject({ type: 'Point', coordinates: nearest })
    expect(wangil.coordinate).toEqual([126.642284, 37.592191])

    const trackById = new Map(sourceTracks.map(item => [item.id, item]))
    const index = buildStationTrackSpatialIndex(sourceLines, sourceTracks)
    const allFeatures = baselinePointFeatures({ ...baseline(sourceLines, sourceTracks), stations: sourceStations }, allVisible)
    let checked = 0, maxDistance = 0, maxDistanceStation = ''
    const exceptions: string[] = []
    for (const station of sourceStations) {
      if (!station.coordinate) continue
      const owned = sourceLines.filter(item => station.lineIds.includes(item.id)).flatMap(item => item.trackSegmentIds ?? []).map(id => trackById.get(id)).filter((item): item is TrackSegment => !!item)
      if (!owned.length) continue
      checked++
      const [sx, sy] = station.coordinate
      const expectedNearest = exhaustiveProjection(station, owned)
      const indexedNearest = nearestStationTrackPoint(station, sourceLines, sourceTracks, index)
      const [px, py] = expectedNearest
      const distance = Math.hypot((px - sx) * Math.cos(sy * Math.PI / 180) * 111_320, (py - sy) * 111_320)
      if (distance > maxDistance) { maxDistance = distance; maxDistanceStation = station.name }
      const actualFeature = allFeatures.features.find(item => item.properties?.id === station.id)!
      const expectedDisplayCoordinate = distance <= STATION_TRACK_DISPLAY_LIMIT_METERS ? expectedNearest : station.coordinate
      expect(indexedNearest?.coordinate ?? station.coordinate, station.name).toEqual(expectedDisplayCoordinate)
      expect(actualFeature.geometry, station.name).toMatchObject({ type: 'Point', coordinates: expectedDisplayCoordinate })
      expect(actualFeature.properties, station.name).toMatchObject({ sourceCoordinate: station.coordinate, displayAdjusted: distance <= STATION_TRACK_DISPLAY_LIMIT_METERS })
      if (distance > STATION_TRACK_DISPLAY_LIMIT_METERS) exceptions.push(`${station.name}:${distance.toFixed(3)}m`)
    }
    expect(checked).toBe(sourceStations.filter(station => station.coordinate && sourceLines.some(line => station.lineIds.includes(line.id) && line.trackSegmentIds?.length)).length)
    expect(checked).toBeGreaterThan(891)
    expect(maxDistanceStation).toBe('왕길')
    expect(maxDistance).toBeCloseTo(300.254, 2)
    expect(exceptions).toEqual([])
  })

  it('reduces candidate segment checks by at least 10x across the full published station dataset', () => {
    const index = buildStationTrackSpatialIndex(sourceLines, sourceTracks)
    const trackById = new Map(sourceTracks.map(track => [track.id, track]))
    let indexedCandidates = 0, exhaustiveCandidates = 0
    for (const station of sourceStations) {
      if (!station.coordinate) continue
      const affiliated = sourceLines.filter(line => station.lineIds.includes(line.id))
      const lineIds = affiliated.map(line => line.id)
      indexedCandidates += stationTrackCandidates(station, index, lineIds).length
      const ids = new Set(affiliated.flatMap(line => line.trackSegmentIds ?? []))
      for (const id of ids) exhaustiveCandidates += Math.max(0, (trackById.get(id)?.geometry.coordinates.length ?? 1) - 1)
    }
    expect(exhaustiveCandidates).toBeGreaterThan(1_000_000)
    expect(indexedCandidates).toBeLessThan(exhaustiveCandidates / 10)
  })

  it('provides the selected station marker even when its line is hidden', () => {
    const data: Baseline = { ...baseline([line('hidden', [])], []), stations: [
      { id: 'shown-on-selection', name: '선택 역', lineIds: ['hidden'], coordinate: [126.97, 37.55], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
      { id: 'without-coordinate', name: '좌표 없음', lineIds: ['hidden'], coordinate: null, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null },
    ] }
    expect(baselinePointFeatures(data, { ...allVisible, operating: false }).features).toEqual([])
    expect(selectedBaselinePointFeature(data, 'shown-on-selection').features[0].properties).toMatchObject({ kind: 'existing', id: 'shown-on-selection', name: '선택 역', color: '#9AA3B1', displayAdjusted: false, sourceCoordinate: [126.97, 37.55] })
    expect(selectedBaselinePointFeature(data, 'without-coordinate').features).toEqual([])
    expect(selectedBaselinePointFeature(data, null).features).toEqual([])
  })

  it('keeps the selected shared-station marker on the solo line track', () => {
    const source: Coordinate = [127, 37.5]
    const lines = [line('seoul-metro-2', ['solo-track']), line('seoul-metro-4', ['other-track'])]
    const tracks = [track('solo-track', [[127.001, 37.5], [127.002, 37.5]]), track('other-track', [[127.0001, 37.5], [127.0002, 37.5]])]
    const station = { id: 'shared-selected', name: '충주역', lineIds: ['seoul-metro-4', 'seoul-metro-2'], coordinate: source, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }
    const data = { ...baseline(lines, tracks), stations: [station] }
    const selectedAll = selectedBaselinePointFeature(data, station.id).features[0]
    const selectedSolo = selectedBaselinePointFeature(data, station.id, 'seoul-metro-2').features[0]
    expect(selectedAll.geometry).toMatchObject({ type: 'Point', coordinates: [127.0001, 37.5] })
    expect(selectedSolo.geometry).toMatchObject({ type: 'Point', coordinates: [127.001, 37.5] })
    expect(selectedAll.properties).toMatchObject({ color: LINE_COLORS['seoul-metro-4'].color })
    expect(selectedSolo.properties).toMatchObject({ color: LINE_COLORS['seoul-metro-2'].color })
    expect(selectedSolo.properties).toMatchObject({ sourceCoordinate: source, displayAdjusted: true })
  })

  it('uses a neutral color when a selected station has no known line', () => {
    const station = { id: 'unassigned', name: '미지정 역', lineIds: [], coordinate: [126.97, 37.55] as Coordinate, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }
    const data = { ...baseline([], []), stations: [station] }
    expect(selectedBaselinePointFeature(data, station.id).features[0].properties).toMatchObject({ color: UNASSIGNED_TRACK_COLOR })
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

  it('does not project a shared station onto another line while solo view is active', () => {
    const source: Coordinate = [126.97, 37.55]
    const lines = [line('solo-a', ['far']), line('other-b', ['near'])]
    const tracks = [track('far', [[126.98, 37.55], [126.981, 37.55]]), track('near', [[126.9701, 37.55], [126.9702, 37.55]])]
    const station = { id: 'shared-solo', name: '공유 역', lineIds: ['solo-a', 'other-b'], coordinate: source, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }
    const points = baselinePointFeatures({ ...baseline(lines, tracks), stations: [station] }, allVisible, 'solo-a')
    expect(points.features[0].geometry).toMatchObject({ type: 'Point', coordinates: source })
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

describe('route branches on the editor map (#99)', () => {
  const scenario: Scenario = { schemaVersion: 2, id: 's', name: '분기', updatedAt: '2026-11-07T00:00:00Z', dataVersion: 'x', routes: [{
    id: 'r', name: '가상 1호선', color: '#0052a4', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] },
    stations: [{ id: 'a', name: 'A', coordinate: [127, 37], along: { segment: 0, t: 0 } }, { id: 'b', name: 'B', coordinate: [127.01, 37], along: { segment: 0, t: 1 } }],
    branches: [{ id: 'k', name: '경인선', fromStationId: 'b', geometry: { type: 'LineString', coordinates: [[127.01, 37], [127.01, 37.01]] }, stations: [{ id: 'c', name: 'C', coordinate: [127.01, 37.01], along: { segment: 0, t: 1 } }] }],
  }] }
  it('draws branch lines in the route colour and branch stations as read-only points without shifting trunk indices', () => {
    const lines = scenarioLineFeatures(scenario).features.map(feature => feature.properties)
    expect(lines).toEqual([{ kind: 'virtual', id: 'r', name: '가상 1호선', color: '#0052a4' }, { kind: 'virtual', id: 'r', branchId: 'k', name: '경인선', color: '#0052a4' }])
    const points = scenarioPointFeatures(scenario).features.map(feature => feature.properties!)
    expect(points.filter(point => point.kind === 'station').map(point => [point.index, point.stationId])).toEqual([[0, 'a'], [1, 'b']])
    expect(points.filter(point => point.kind === 'branch-station')).toEqual([{ kind: 'branch-station', stationId: 'c', routeId: 'r', branchId: 'k', name: 'C', onLine: true, color: '#0052a4' }])
  })
})
