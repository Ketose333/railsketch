import { curveHandle, routeAlignment, sampleAlignmentSegments } from './alignment'
import { lineColor, UNASSIGNED_TRACK_COLOR } from '../config'
import type { Baseline } from './baseline'
import { routeColor } from './scenario'
import { sectionBranchId } from './routeSections'
import type { Coordinate, NetworkStatus, RailLine, Scenario, TrackSegment } from '../types'

export type Visibility = Record<NetworkStatus, boolean>
type Collection = GeoJSON.FeatureCollection

/** 선로 id → 그 선로를 참조하는 노선들(rail-lines.json 순서 고정 → 나란히 그릴 때 순서가 매번 같다). */
export function trackOwners(lines: RailLine[]): Map<string, RailLine[]> {
  const owners = new Map<string, RailLine[]>()
  for (const line of lines) for (const id of new Set(line.trackSegmentIds ?? [])) {
    const list = owners.get(id)
    if (list) list.push(line)
    else owners.set(id, [line])
  }
  return owners
}

/**
 * 시작→끝 벡터의 주축(동서/남북)이 동쪽 또는 북쪽을 향하면 정방향(1), 아니면 역방향(-1).
 * 홀로 있는 way 의 기준 규칙이다. 이어진 way 사이에서는 trackDirections 가 연속성으로 덮어쓴다
 * (대각선 부근에서는 이 규칙만으로 이웃한 way 의 방향이 뒤바뀐다).
 */
export function trackDirection(coordinates: Coordinate[]): 1 | -1 {
  const [start, end] = [coordinates[0], coordinates[coordinates.length - 1]]
  const dx = (end[0] - start[0]) * Math.cos(((start[1] + end[1]) / 2) * Math.PI / 180)
  const dy = end[1] - start[1]
  return (Math.abs(dx) >= Math.abs(dy) ? dx : dy) >= 0 ? 1 : -1
}

const endpointKey = (point: Coordinate) => `${point[0].toFixed(6)},${point[1].toFixed(6)}`

export const STATION_TRACK_DISPLAY_LIMIT_METERS = 325
const METERS_PER_DEGREE = 111_320
const STATION_TRACK_GRID_CELL_DEGREES = 0.005
type StationTrackSegment = { lineIds: string[]; trackId: string; segmentIndex: number; a: Coordinate; b: Coordinate }
export type StationTrackSpatialIndex = ReadonlyMap<string, readonly StationTrackSegment[]>
const spatialCellKey = (longitude: number, latitude: number) => `${Math.floor(longitude / STATION_TRACK_GRID_CELL_DEGREES)},${Math.floor(latitude / STATION_TRACK_GRID_CELL_DEGREES)}`
const stationTrackSpatialIndexCache = new WeakMap<RailLine[], WeakMap<TrackSegment[], StationTrackSpatialIndex>>()

/** 325m 확장 bbox에 소속 선로 선분을 등록해 역마다 근방 후보만 검사한다. */
export function buildStationTrackSpatialIndex(lines: RailLine[], tracks: TrackSegment[]): StationTrackSpatialIndex {
  let byTracks = stationTrackSpatialIndexCache.get(lines)
  const cached = byTracks?.get(tracks)
  if (cached) return cached
  const owners = trackOwners(lines)
  const cells = new Map<string, StationTrackSegment[]>()
  const latitudeBuffer = STATION_TRACK_DISPLAY_LIMIT_METERS / METERS_PER_DEGREE
  for (const track of tracks) {
    const lineIds = owners.get(track.id)?.map(line => line.id) ?? []
    if (!lineIds.length) continue
    const coordinates = track.geometry.coordinates
    for (let segmentIndex = 1; segmentIndex < coordinates.length; segmentIndex++) {
      const a = coordinates[segmentIndex - 1], b = coordinates[segmentIndex]
      const maxAbsLatitude = Math.max(Math.abs(a[1]), Math.abs(b[1]))
      const longitudeBuffer = latitudeBuffer / Math.max(.01, Math.cos(maxAbsLatitude * Math.PI / 180))
      const minX = Math.floor((Math.min(a[0], b[0]) - longitudeBuffer) / STATION_TRACK_GRID_CELL_DEGREES)
      const maxX = Math.floor((Math.max(a[0], b[0]) + longitudeBuffer) / STATION_TRACK_GRID_CELL_DEGREES)
      const minY = Math.floor((Math.min(a[1], b[1]) - latitudeBuffer) / STATION_TRACK_GRID_CELL_DEGREES)
      const maxY = Math.floor((Math.max(a[1], b[1]) + latitudeBuffer) / STATION_TRACK_GRID_CELL_DEGREES)
      const segment = { lineIds, trackId: track.id, segmentIndex: segmentIndex - 1, a, b }
      for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) {
        const key = `${x},${y}`, bucket = cells.get(key)
        if (bucket) bucket.push(segment)
        else cells.set(key, [segment])
      }
    }
  }
  byTracks ??= new WeakMap()
  byTracks.set(tracks, cells)
  stationTrackSpatialIndexCache.set(lines, byTracks)
  return cells
}

/** 한 역과 같은 grid cell에 있는 해당 소속 노선의 선분만 반환한다. */
export function stationTrackCandidates(station: Pick<Baseline['stations'][number], 'coordinate' | 'lineIds'>, index: StationTrackSpatialIndex, eligibleLineIds: readonly string[] = station.lineIds): readonly StationTrackSegment[] {
  if (!station.coordinate) return []
  const lineIds = new Set(eligibleLineIds)
  return (index.get(spatialCellKey(station.coordinate[0], station.coordinate[1])) ?? []).filter(segment => segment.lineIds.some(id => lineIds.has(id)))
}

/** 원천 좌표는 그대로 두고, 표시용으로만 소속 OSM 선로의 가장 가까운 점을 찾는다. */
export function nearestStationTrackPoint(station: Pick<Baseline['stations'][number], 'coordinate' | 'lineIds'>, lines: RailLine[], tracks: TrackSegment[], index: StationTrackSpatialIndex = buildStationTrackSpatialIndex(lines, tracks)): { coordinate: Coordinate; distanceMeters: number } | null {
  if (!station.coordinate) return null
  let nearest: { coordinate: Coordinate; distanceMeters: number } | null = null
  const [sx, sy] = station.coordinate
  const cos = Math.cos(sy * Math.PI / 180)
  const eligibleLineIds = lines.filter(line => station.lineIds.includes(line.id)).map(line => line.id)
  for (const { a, b } of stationTrackCandidates(station, index, eligibleLineIds)) {
    const ax = (a[0] - sx) * cos * METERS_PER_DEGREE, ay = (a[1] - sy) * METERS_PER_DEGREE
    const bx = (b[0] - sx) * cos * METERS_PER_DEGREE, by = (b[1] - sy) * METERS_PER_DEGREE
    const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy
    const t = length2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2)) : 0
    const distanceMeters = Math.hypot(ax + t * dx, ay + t * dy)
    if (!nearest || distanceMeters < nearest.distanceMeters) nearest = {
      coordinate: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])], distanceMeters,
    }
  }
  return nearest && nearest.distanceMeters <= STATION_TRACK_DISPLAY_LIMIT_METERS ? nearest : null
}

export function stationDisplayProjection(baseline: Baseline, station: Baseline['stations'][number], soloLineId: string | null = null, index: StationTrackSpatialIndex = buildStationTrackSpatialIndex(baseline.lines, baseline.tracks)) {
  const soloLine = soloLineId ? baseline.lines.find(line => line.id === soloLineId) : undefined
  const lines = soloLine ? [soloLine] : baseline.lines
  return nearestStationTrackPoint(station, lines, baseline.tracks, index)
}

/** 지도 점·선택 강조·카메라 이동이 공유하는 표시 좌표. 원천 station.coordinate는 수정하지 않는다. */
export function stationDisplayCoordinate(baseline: Baseline, stationId: string, soloLineId: string | null = null): Coordinate | null {
  const station = baseline.stations.find(item => item.id === stationId)
  if (!station?.coordinate) return null
  return stationDisplayProjection(baseline, station, soloLineId)?.coordinate ?? station.coordinate
}

/**
 * line-offset 은 그린 방향 기준 오른쪽이 +라서, way 마다 그려진 방향이 제각각이면 공유 선로에서 노선 순서가 좌우로 뒤바뀐다.
 * 끝점이 맞닿은 way 를 연결 성분으로 묶고, 성분마다 첫 way 는 trackDirection 으로 정한 뒤
 * 나머지는 진행 방향이 이어지도록 너비 우선으로 전파한다(분기점은 먼저 닿은 way 가 우선).
 * 노선에 귀속되지 않은 선로는 오프셋을 쓰지 않으므로 제외한다.
 */
export function trackDirections(tracks: TrackSegment[], owners: Map<string, RailLine[]>): Map<string, 1 | -1> {
  const usable = tracks.filter(track => track.geometry.coordinates.length >= 2 && owners.get(track.id)?.length)
  const ends = new Map<string, { track: number; atStart: boolean }[]>()
  usable.forEach((track, index) => {
    const coordinates = track.geometry.coordinates
    for (const [point, atStart] of [[coordinates[0], true], [coordinates[coordinates.length - 1], false]] as const) {
      const key = endpointKey(point)
      const list = ends.get(key)
      if (list) list.push({ track: index, atStart })
      else ends.set(key, [{ track: index, atStart }])
    }
  })
  const directions = new Map<string, 1 | -1>()
  for (const seed of usable) {
    if (directions.has(seed.id)) continue
    directions.set(seed.id, trackDirection(seed.geometry.coordinates))
    const queue = [seed]
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head]
      const direction = directions.get(current.id)!
      const coordinates = current.geometry.coordinates
      const exit = endpointKey(direction === 1 ? coordinates[coordinates.length - 1] : coordinates[0])
      const entry = endpointKey(direction === 1 ? coordinates[0] : coordinates[coordinates.length - 1])
      for (const [key, leaving] of [[exit, true], [entry, false]] as const) for (const neighbour of ends.get(key) ?? []) {
        const next = usable[neighbour.track]
        if (directions.has(next.id)) continue
        const nextCoordinates = next.geometry.coordinates
        const nextStart = endpointKey(nextCoordinates[0]), nextEnd = endpointKey(nextCoordinates[nextCoordinates.length - 1])
        // 양 끝이 모두 맞닿은 way(나란한 복선)는 이어 달리지 않고 같은 방향으로 나란히 놓는다.
        if (exit !== entry && nextStart !== nextEnd && (nextStart === entry || nextStart === exit) && (nextEnd === entry || nextEnd === exit)) directions.set(next.id, nextStart === entry ? 1 : -1)
        // 나가는 끝에 이어진 way 는 그 점에서 출발해야 하고, 들어오는 끝에 이어진 way 는 그 점으로 도착해야 한다.
        else directions.set(next.id, neighbour.atStart === leaving ? 1 : -1)
        queue.push(next)
      }
    }
  }
  return directions
}

/** 선택 노선 강조용 필터(선택이 없으면 어떤 피처도 맞지 않는다). 데이터를 다시 올리지 않고 레이어 필터·페인트만 바꾼다. */
export const selectedFilter = (lineId: string | null) => ['==', ['get', 'lineId'], lineId ?? '__none__']
/** 선택이 있을 때 선택 노선이 아닌 피처를 흐리게 하는 투명도(선택이 없으면 기본값). */
export const dimmedOpacity = (base: number, dim: number, lineId: string | null): number | unknown[] => lineId ? ['case', ['==', ['get', 'lineId'], lineId], base, dim] : base
/** 노선에 묶이지 않은 피처(외곽선·미귀속 선로)를 선택 중에 흐리게 하는 투명도. */
export const dimWhenSelected = (base: number, dim: number, lineId: string | null): number => lineId ? dim : base

/**
 * '이 노선만 보기'(#65): 그 노선 하나만 남긴 기준망과 그 노선이 늘 보이는 표시 상태.
 * 상태별 표시 토글보다 우선하며, 노선이 없으면(자료가 바뀌어 사라진 경우 등) null 로 전체 보기와 같다.
 * 저장 시나리오에는 영향이 없는 화면 상태다.
 */
export function soloScope(baseline: Baseline, visible: Visibility, soloLineId: string | null): { baseline: Baseline; visible: Visibility } | null {
  const line = soloLineId ? baseline.lines.find(item => item.id === soloLineId) : undefined
  if (!line) return null
  return { baseline: { ...baseline, lines: [line] }, visible: { ...visible, [line.status]: true } }
}

/**
 * 기준망 선형 피처(기준망·표시 상태가 바뀔 때만 다시 계산). 선택 강조는 레이어 스타일로 처리한다.
 * - 물리 선로: 참조하는 노선 수만큼 복제해 노선색 + slot(가운데 기준 좌우 오프셋 번호, 선로 방향 보정)으로 나란히 그린다.
 *   어떤 노선에도 귀속되지 않은 선로는 운영 중 레이어가 켜져 있을 때만 흐린 회색(unassigned).
 */
export function baselineLineFeatures(baseline: Baseline, visible: Visibility, soloLineId: string | null = null): Collection {
  const features: GeoJSON.Feature[] = []
  const solo = soloScope(baseline, visible, soloLineId)
  if (solo) { baseline = solo.baseline; visible = solo.visible }
  const owners = trackOwners(baseline.lines)
  const directions = trackDirections(baseline.tracks, owners)
  for (const track of baseline.tracks) {
    if (track.geometry.coordinates.length < 2) continue
    const shown = (owners.get(track.id) ?? []).filter(line => visible[line.status])
    if (!shown.length) {
      if (!solo && visible.operating && !owners.get(track.id)?.length) features.push({ type: 'Feature', properties: { kind: 'track', id: track.id, lineId: '', color: UNASSIGNED_TRACK_COLOR, slot: 0, count: 1, assigned: false }, geometry: track.geometry })
      continue
    }
    features.push({ type: 'Feature', properties: { kind: 'casing', id: track.id, count: shown.length }, geometry: track.geometry })
    const direction = directions.get(track.id) ?? trackDirection(track.geometry.coordinates)
    shown.forEach((line, index) => {
      const slot = (index - (shown.length - 1) / 2) * direction
      features.push({ type: 'Feature', properties: { kind: 'track', id: track.id, lineId: line.id, color: lineColor(line), slot: slot === 0 ? 0 : slot, count: shown.length, assigned: true }, geometry: track.geometry })
    })
  }
  for (const line of baseline.lines) if (visible[line.status] && line.geometry && line.geometry.coordinates.length >= 2) {
    features.push({ type: 'Feature', properties: { kind: 'line', id: line.id, lineId: line.id, status: line.status, name: line.name, color: lineColor(line), dashed: line.status !== 'operating' }, geometry: line.geometry })
  }
  return { type: 'FeatureCollection', features }
}

export function baselinePointFeatures(baseline: Baseline, visible: Visibility, soloLineId: string | null = null, stationTrackIndex?: StationTrackSpatialIndex): Collection {
  const features: GeoJSON.Feature[] = []
  const solo = soloScope(baseline, visible, soloLineId)
  if (solo) { baseline = solo.baseline; visible = solo.visible }
  const trackIndex = stationTrackIndex ?? buildStationTrackSpatialIndex(baseline.lines, baseline.tracks)
  const lineById = new Map(baseline.lines.map(line => [line.id, line]))
  for (const station of baseline.stations) if (station.coordinate && station.lineIds.some(id => { const line = lineById.get(id); return line && visible[line.status] })) {
    const projection = stationDisplayProjection(baseline, station, soloLineId, trackIndex)
    const adjusted = !!projection
    features.push({ type: 'Feature', properties: { kind: 'existing', id: station.id, name: station.name, displayAdjusted: adjusted, displayOffsetMeters: adjusted ? Math.round(projection.distanceMeters) : 0, sourceCoordinate: station.coordinate }, geometry: { type: 'Point', coordinates: projection?.coordinate ?? station.coordinate } })
  }
  return { type: 'FeatureCollection', features }
}

/** 선택 역은 상태별 표시 필터와 독립적으로 지도에 남긴다. 좌표가 없으면 상세 정보만 제공한다. */
export function selectedBaselinePointFeature(baseline: Baseline, stationId: string | null, soloLineId: string | null = null, stationTrackIndex?: StationTrackSpatialIndex): Collection {
  const station = baseline.stations.find(item => item.id === stationId)
  if (!station?.coordinate) return { type: 'FeatureCollection', features: [] }
  const projection = stationDisplayProjection(baseline, station, soloLineId, stationTrackIndex)
  const memberLines = station.lineIds.map(id => baseline.lines.find(line => line.id === id)).filter((line): line is RailLine => !!line)
  const selectedLine = memberLines.find(line => line.id === soloLineId) ?? memberLines[0]
  const color = selectedLine ? lineColor(selectedLine) : UNASSIGNED_TRACK_COLOR
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { kind: 'existing', id: station.id, name: station.name, color, displayAdjusted: !!projection, displayOffsetMeters: projection ? Math.round(projection.distanceMeters) : 0, sourceCoordinate: station.coordinate }, geometry: { type: 'Point', coordinates: projection?.coordinate ?? station.coordinate } }] }
}

/** 사용자 가상 노선(드래그 중 자주 바뀌므로 기준망과 다른 source 로 분리). color 는 사용자가 고른 노선색(미지정 시 기본 분홍). */
export function scenarioLineFeatures(scenario: Scenario): Collection {
  const features: GeoJSON.Feature[] = []
  for (const route of scenario.routes) if (route.geometry.coordinates.length >= 2) features.push({ type: 'Feature', properties: { kind: 'virtual', id: route.id, name: route.name, color: routeColor(route) }, geometry: route.geometry })
  // 노선 분기(#99)는 같은 노선의 같은 색 선이다. 편집 중이 아닌 구간(분기, 구간 뷰에서는 본선 표식)은 branchId 를 가지며 누르면 그 구간을 고른다.
  for (const route of scenario.routes) for (const branch of route.branches ?? []) features.push({ type: 'Feature', properties: { kind: 'virtual', id: route.id, branchId: branch.id, name: branch.name ?? route.name, color: routeColor(route) }, geometry: branch.geometry })
  return { type: 'FeatureCollection', features }
}

/** The adopted original proposal is a separate immutable visual reference for the active design. */
export function proposalReferenceFeatures(scenario: Scenario): Collection {
  const reference = scenario.routes[0]?.proposalReference
  return { type: 'FeatureCollection', features: reference ? [{ type: 'Feature', properties: { kind: 'proposal-reference', name: reference.name }, geometry: reference.geometry }] : [] }
}

/**
 * 편집점(앵커·손잡이·역)이 속한 편집 구간 키. 노선·구간(#99)을 바꾼 직후 지도에 아직 남은 이전 구간의 점을
 * 지금 구간의 같은 번호로 오인해 끄는 일을 막는 데 쓴다.
 */
export const editSectionKey = (scenario: Scenario) => `${scenario.routes[0]?.id ?? ''}:${sectionBranchId(scenario) ?? ''}`

export function scenarioPointFeatures(scenario: Scenario): Collection {
  const features: GeoJSON.Feature[] = []
  const route = scenario.routes[0]
  if (route) {
    const section = editSectionKey(scenario)
    const alignment = routeAlignment(route)
    const color = routeColor(route)
    alignment.anchors.forEach((coordinate, index) => features.push({ type: 'Feature', properties: { kind: 'vertex', index, color, section }, geometry: { type: 'Point', coordinates: coordinate } }))
    alignment.controls.forEach((_control, index) => {
      for (let handle = 0; handle < (alignment.cubicControls?.[index] ? 2 : 1); handle++) {
        const coordinate = curveHandle(alignment, index, handle)
        if (coordinate) features.push({ type: 'Feature', properties: { kind: 'control', index, handle, color, section }, geometry: { type: 'Point', coordinates: coordinate } })
      }
    })
    route.stations.forEach((station, index) => features.push({ type: 'Feature', properties: { kind: 'station', index, section, stationId: station.id, routeId: route.id, interchange: !!station.interchangeId, ...(station.interchangeId && { interchangeId: station.interchangeId }), name: station.name, onLine: !!station.along, color }, geometry: { type: 'Point', coordinates: station.coordinate } }))
  }
  // 편집 중이 아닌 구간의 역(#99)은 편집 구간 역 번호(index)와 섞이지 않도록 별도 종류로 두며 끌 수 없다(누르면 그 구간을 고른다).
  scenario.routes.forEach((item, routeIndex) => { for (const branch of item.branches ?? []) for (const station of branch.stations) features.push({ type: 'Feature', properties: { kind: 'branch-station', stationId: station.id, routeId: item.id, branchId: branch.id, name: station.name, onLine: !!station.along, color: routeColor(item), ...(routeIndex > 0 && { inactive: true }) }, geometry: { type: 'Point', coordinates: station.coordinate } }) })
  for (const other of scenario.routes.slice(1)) other.stations.forEach((station, index) => features.push({ type: 'Feature', properties: { kind: 'station', index, stationId: station.id, routeId: other.id, interchange: !!station.interchangeId, ...(station.interchangeId && { interchangeId: station.interchangeId }), name: station.name, onLine: !!station.along, color: routeColor(other), inactive: true }, geometry: { type: 'Point', coordinates: station.coordinate } }))
  return { type: 'FeatureCollection', features }
}

export function scenarioControlGuides(scenario: Scenario): Collection {
  const route = scenario.routes[0]
  if (!route) return { type: 'FeatureCollection', features: [] }
  const alignment = routeAlignment(route)
  const features: GeoJSON.Feature[] = []
  alignment.cubicControls?.forEach((controls, index) => {
    if (!controls) return
    for (const [anchor, control] of [[alignment.anchors[index], controls[0]], [alignment.anchors[index + 1], controls[1]]]) {
      features.push({ type: 'Feature', properties: { color: routeColor(route) }, geometry: { type: 'LineString', coordinates: [anchor, control] } })
    }
  })
  return { type: 'FeatureCollection', features }
}

export function selectedScenarioSegmentFeature(scenario: Scenario, index: number | null): Collection {
  if (index === null) return { type: 'FeatureCollection', features: [] }
  const coordinates = sampleAlignmentSegments(routeAlignment(scenario.routes[0]))[index]
  return { type: 'FeatureCollection', features: coordinates ? [{ type: 'Feature', properties: { kind: 'selected-segment', index, color: routeColor(scenario.routes[0]) }, geometry: { type: 'LineString', coordinates } }] : [] }
}
