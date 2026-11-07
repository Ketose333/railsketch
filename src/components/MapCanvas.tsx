import { useEffect, useMemo, useRef, type RefObject } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, SymbolLayerSpecification, FilterSpecification, GeoJSONSource, Map as MapInstance } from 'maplibre-gl'
import type { Baseline } from '../lib/baseline'
import { baselineLineFeatures, baselinePointFeatures, buildStationTrackSpatialIndex, dimmedOpacity, dimWhenSelected, proposalReferenceFeatures, editSectionKey, scenarioLineFeatures, scenarioPointFeatures, scenarioControlGuides, selectedScenarioSegmentFeature, selectedBaselinePointFeature, selectedFilter } from '../lib/mapFeatures'
import type { StationNameMode } from '../lib/editorView'
import { initialView } from '../lib/initialView'
import { blankStyle, EDITOR_MAP_ATTRIBUTION, editHandlePaint, fetchMapStyle, lineCasingWidth, lineWidth, RAIL_LINE_LAYOUT, selectionCasingWidth, selectionWidth, STATION_LABEL_MINZOOM, stationCirclePaint, stationLabelLayout, stationLabelPaint, THEME_PAINT, VIRTUAL_STATION_HIT_PAINT, virtualStationCirclePaint, zoomedWidth, type Theme } from '../lib/theme'
import type { Coordinate, NetworkStatus, Scenario } from '../types'
import type { Mode } from './EditorToolbar'
import { DragClickGuard } from '../lib/dragClickGuard'
import { nearestRouteSegment, selectedSegmentIndex } from '../lib/alignment'
import { stationPreview } from '../lib/editorPreview'
import { projectToSegments } from '../lib/stationAlong'
import { routeSegments } from '../lib/alignment'
import { screenNearTest, type NearTest } from '../lib/stationEditing'
import type { DragTarget, Selected } from './InspectorPanel'
import { ANCHOR_MARKER_ID, refreshAnchorMarker } from '../lib/anchorMarker'
import { routeColor } from '../lib/scenario'
import { sectionBranchId, TRUNK_SECTION_ID } from '../lib/routeSections'
import { VIRTUAL_LINE_COLOR } from '../config'

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
type Props = {
  scenario: Scenario; selected: Selected; baseline: Baseline; visible: Record<NetworkStatus, boolean>; mode: Mode; selectedLineId: string | null; selectedExistingStationId: string | null; theme: Theme
  /** '이 노선만 보기'(#65) 대상 기준망 노선. null 이면 전체. */
  soloLineId?: string | null
  stationNameMode?: StationNameMode; viewing?: boolean
  mapRef: RefObject<MapInstance | null>; onAddVertex: (point: Coordinate) => void; onAddStation: (point: Coordinate, isNear: NearTest, isAnchorNear?: NearTest) => void; onInsertAnchor?: (index: number, point: Coordinate) => void; onConnectVirtual?: (routeId: string, stationId: string) => void; onSelectVirtualStation?: (routeId: string, stationId: string) => void; onSelectRoute?: (routeId: string) => void; onSelectBranch?: (branchId: string | null) => void
  onConnect: (id: string, name: string) => void; onSelect: (selection: Selected) => void; onSelectExistingStation: (id: string | null) => void; onDragStart: () => void
  onDragEnd: () => void; onDrag: (selection: DragTarget, point: Coordinate, isAnchorNear?: NearTest) => void; onMessage: (message: string) => void
}

const is = (key: string, value: string | boolean): ExpressionSpecification => ['==', ['get', key], value]

/** 기준망(드물게 바뀜)과 가상 노선(드래그마다 바뀜)을 source 로 분리해, 드래그 중 기준망 전체를 다시 올리지 않는다. */
const SOURCES = ['baseline-lines', 'baseline-points', 'selected-existing-point', 'scenario-lines', 'scenario-points', 'selected-scenario-segment', 'proposal-reference', 'curve-guides', 'edit-preview'] as const
/** 가상 정차역은 기존 역과 같은 작은 원이라, 잡기 쉽도록 보이지 않는 넓은 원을 함께 두고 그것으로 끌기 대상을 찾는다. */
const EDIT_LAYERS = ['virtual-station-hit', 'virtual-stations', 'vertices', 'curve-controls']
/**
 * 잡을 점이 겹칠 때의 선택(#69). queryRenderedFeatures 는 위에 그려진 레이어부터 돌려줘 역이 항상 앞서므로,
 * 곡선 핸들(곡선 구간마다 표시)이 역과 겹치면 핸들을 잡을 수 없다. 반대로 핸들을 무조건 앞세우면
 * 핸들 반경 안의 역이나 앵커를 잡을 수 없다. 그래서 클릭 화면 좌표에 가장 가까운 점을 고르고,
 * 1px 이내로 같으면 역을 먼저 잡고, Shift에서는 곡선 손잡이·앵커를 먼저 잡는다.
 */
const EDIT_PICK_ORDER = ['virtual-station-hit', 'virtual-stations', 'curve-controls', 'vertices']
const SHIFT_PICK_ORDER = ['curve-controls', 'vertices', 'virtual-station-hit', 'virtual-stations']
const PICK_TIE_PX = 1
type PickHit = { layer?: { id: string }; geometry?: unknown }
export function pickEditHit<T extends PickHit>(hits: T[], click: { x: number; y: number }, project: (coordinate: Coordinate) => { x: number; y: number }, preferAnchor = false): T | undefined {
  const order = preferAnchor ? SHIFT_PICK_ORDER : EDIT_PICK_ORDER
  const rank = (hit: T) => { const index = order.indexOf(hit.layer?.id ?? ''); return index < 0 ? order.length : index }
  const distance = (hit: T) => {
    const geometry = hit.geometry as { type?: string; coordinates?: Coordinate } | undefined
    if (geometry?.type !== 'Point' || !geometry.coordinates) return Infinity
    const at = project(geometry.coordinates)
    return Math.hypot(at.x - click.x, at.y - click.y)
  }
  const scored = hits.map(hit => ({ hit, distance: distance(hit) }))
  const nearest = Math.min(...scored.map(item => item.distance))
  return scored.filter(item => item.distance <= nearest + PICK_TIE_PX).reduce<{ hit: T; distance: number } | undefined>((best, item) => best === undefined || rank(item.hit) < rank(best.hit) || (rank(item.hit) === rank(best.hit) && item.distance < best.distance) ? item : best, undefined)?.hit
}

/**
 * 노선 폭·테두리·선택 강조·역 표시는 lib/theme 의 공통 스타일을 쓴다(#59).
 * 가상 노선은 기존 노선과 같은 폭·테마 테두리로 그리고, 색만 사용자가 고른 노선색(feature 의 color)을 쓴다.
 */
export function addOverlay(map: MapInstance, theme: Theme, anchorColor = VIRTUAL_LINE_COLOR) {
  refreshAnchorMarker(map, anchorColor)
  if (map.getSource('baseline-lines')) return
  const paint = THEME_PAINT[theme]
  const color: ExpressionSpecification = ['get', 'color']
  for (const id of SOURCES) map.addSource(id, { type: 'geojson', data: EMPTY })
  map.addLayer({ id: 'unassigned-tracks', type: 'line', source: 'baseline-lines', filter: ['all', is('kind', 'track'), is('assigned', false)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': zoomedWidth(width => width * 0.7), 'line-opacity': paint.unassigned } })
  map.addLayer({ id: 'track-casing', type: 'line', source: 'baseline-lines', filter: is('kind', 'casing'), layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.casing, 'line-opacity': paint.casingOpacity, 'line-width': lineCasingWidth(['get', 'count']) } })
  map.addLayer({ id: 'physical-tracks', type: 'line', source: 'baseline-lines', filter: ['all', is('kind', 'track'), is('assigned', true)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': lineWidth(), 'line-offset': zoomedWidth(width => ['*', ['get', 'slot'], width]), 'line-opacity': 1 } })
  map.addLayer({ id: 'baseline-lines', type: 'line', source: 'baseline-lines', filter: ['all', is('kind', 'line'), is('dashed', false)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': lineWidth(), 'line-opacity': 0.9 } })
  map.addLayer({ id: 'baseline-lines-planned', type: 'line', source: 'baseline-lines', filter: ['all', is('kind', 'line'), is('dashed', true)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': lineWidth(), 'line-dasharray': [2, 2], 'line-opacity': 0.8 } })
  map.addLayer({ id: 'selected-casing', type: 'line', source: 'baseline-lines', filter: selectedFilter(null) as FilterSpecification, layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.selection, 'line-opacity': 0.9, 'line-width': selectionCasingWidth() } })
  map.addLayer({ id: 'selected-tracks', type: 'line', source: 'baseline-lines', filter: selectedFilter(null) as FilterSpecification, layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': selectionWidth() } })
  map.addLayer({ id: 'proposal-reference-line', type: 'line', source: 'proposal-reference', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': theme === 'dark' ? '#cbd5e1' : '#475569', 'line-width': lineCasingWidth(1), 'line-dasharray': [1, 2], 'line-opacity': 0.7 } })
  map.addLayer({ id: 'virtual-casing', type: 'line', source: 'scenario-lines', filter: is('kind', 'virtual'), layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.casing, 'line-opacity': paint.casingOpacity, 'line-width': lineCasingWidth(1) } })
  map.addLayer({ id: 'virtual-line', type: 'line', source: 'scenario-lines', filter: is('kind', 'virtual'), layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': lineWidth() } })
  map.addLayer({ id: 'selected-virtual-casing', type: 'line', source: 'selected-scenario-segment', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.selection, 'line-opacity': 0.9, 'line-width': selectionCasingWidth() } })
  map.addLayer({ id: 'selected-virtual-segment', type: 'line', source: 'selected-scenario-segment', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': selectionWidth() } })
  map.addLayer({ id: 'existing-stations', type: 'circle', source: 'baseline-points', filter: is('kind', 'existing'), paint: stationCirclePaint(theme) })
  map.addLayer({ id: 'existing-station-labels', type: 'symbol', source: 'baseline-points', minzoom: STATION_LABEL_MINZOOM, filter: is('kind', 'existing'), layout: stationLabelLayout(), paint: stationLabelPaint(theme) })
  map.addLayer({ id: 'selected-existing-station', type: 'circle', source: 'selected-existing-point', filter: is('kind', 'existing'), paint: { 'circle-radius': 9, 'circle-color': color, 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' } })
  map.addLayer({ id: 'selected-existing-station-label', type: 'symbol', source: 'selected-existing-point', filter: is('kind', 'existing'), layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 14, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: { 'text-color': theme === 'dark' ? '#ffffff' : '#111827', 'text-halo-color': paint.stationFill, 'text-halo-width': 2.5 } })
  map.addLayer({ id: 'curve-guide-lines', type: 'line', source: 'curve-guides', paint: { 'line-color': color, 'line-width': 1.5, 'line-dasharray': [2, 2], 'line-opacity': .65 } })
  map.addLayer({ id: 'vertices', type: 'symbol', source: 'scenario-points', filter: is('kind', 'vertex'), layout: { 'icon-image': ANCHOR_MARKER_ID, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport' } })
  map.addLayer({ id: 'curve-controls', type: 'circle', source: 'scenario-points', filter: is('kind', 'control'), paint: editHandlePaint('control') })
  map.addLayer({ id: 'virtual-transfer-ring', type: 'circle', source: 'scenario-points', filter: ['all', is('kind', 'station'), is('interchange', true)], paint: { 'circle-radius': 8, 'circle-color': paint.stationFill, 'circle-stroke-color': theme === 'dark' ? '#ffffff' : '#172033', 'circle-stroke-width': 2 } })
  map.addLayer({ id: 'virtual-stations', type: 'circle', source: 'scenario-points', filter: is('kind', 'station'), paint: virtualStationCirclePaint(theme) })
  // 노선 분기 역(#99): 읽기 전용 표시라 선택·끌기 대상 레이어(EDIT_LAYERS)에 넣지 않는다.
  map.addLayer({ id: 'branch-stations', type: 'circle', source: 'scenario-points', filter: is('kind', 'branch-station'), paint: virtualStationCirclePaint(theme) })
  map.addLayer({ id: 'virtual-station-hit', type: 'circle', source: 'scenario-points', filter: is('kind', 'station'), paint: VIRTUAL_STATION_HIT_PAINT })
  map.addLayer({ id: 'selected-virtual-station-label', type: 'symbol', source: 'scenario-points', filter: ['all', is('kind', 'station'), ['==', ['get', 'index'], -1]], layout: { ...stationLabelLayout(), 'text-allow-overlap': true }, paint: stationLabelPaint(theme) })
  map.addLayer({ id: 'virtual-station-labels', type: 'symbol', source: 'scenario-points', minzoom: STATION_LABEL_MINZOOM, filter: is('kind', 'station'), layout: stationLabelLayout(), paint: stationLabelPaint(theme) })
  map.addLayer({ id: 'branch-station-labels', type: 'symbol', source: 'scenario-points', minzoom: STATION_LABEL_MINZOOM, filter: is('kind', 'branch-station'), layout: stationLabelLayout(), paint: stationLabelPaint(theme) })
  map.addLayer({ id: 'edit-preview-dot', type: 'circle', source: 'edit-preview', paint: { 'circle-radius': 7, 'circle-color': color, 'circle-opacity': .6, 'circle-stroke-width': 2, 'circle-stroke-color': '#ffffff' } })
  map.addLayer({ id: 'edit-preview-label', type: 'symbol', source: 'edit-preview', layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-offset': [0, 1.5], 'text-anchor': 'top', 'text-allow-overlap': true }, paint: stationLabelPaint(theme) })
}

export default function MapCanvas(props: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const stationTrackIndex = useMemo(() => buildStationTrackSpatialIndex(props.baseline.lines, props.baseline.tracks), [props.baseline.lines, props.baseline.tracks])
  const stationTrackIndexRef = useRef(stationTrackIndex)
  stationTrackIndexRef.current = stationTrackIndex
  const drag = useRef<DragTarget | null>(null)
  const dragHasMoved = useRef(false)
  const clickGuard = useRef(new DragClickGuard())
  const backgroundText = useRef(new Map<string, NonNullable<SymbolLayerSpecification['layout']>['text-field']>())
  const styleRequest = useRef(0)
  const userMoved = useRef(false)
  const viewApplied = useRef(false)
  latest.current = props

  const setData = (map: MapInstance, id: typeof SOURCES[number], data: GeoJSON.FeatureCollection) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
  const refreshBaseline = (map: MapInstance) => {
    const { baseline, visible, soloLineId = null } = latest.current
    setData(map, 'baseline-lines', baselineLineFeatures(baseline, visible, soloLineId))
    setData(map, 'baseline-points', baselinePointFeatures(baseline, visible, soloLineId, stationTrackIndexRef.current))
    setData(map, 'selected-existing-point', selectedBaselinePointFeature(baseline, latest.current.selectedExistingStationId, latest.current.soloLineId ?? null, stationTrackIndexRef.current))
  }
  /** 선택 강조는 데이터를 다시 올리지 않고 레이어 필터·투명도만 바꾼다(선로 1만 개 규모에서 선택이 즉시 반응하도록). */
  const applySelection = (map: MapInstance) => {
    const { selectedExistingStationId, theme } = latest.current
    const selectedLineId = latest.current.viewing ? null : latest.current.selectedLineId
    if (!map.getLayer('selected-tracks')) return
    const paint = THEME_PAINT[theme]
    const opacity = (id: string, value: number | unknown[]) => map.setPaintProperty(id, 'line-opacity', value as number | ExpressionSpecification)
    opacity('unassigned-tracks', dimWhenSelected(paint.unassigned, 0.2, selectedLineId))
    opacity('track-casing', dimWhenSelected(paint.casingOpacity, paint.casingOpacity * 0.3, selectedLineId))
    opacity('physical-tracks', dimmedOpacity(1, 0.18, selectedLineId))
    opacity('baseline-lines', dimmedOpacity(0.9, 0.18, selectedLineId))
    opacity('baseline-lines-planned', dimmedOpacity(0.8, 0.18, selectedLineId))
    map.setFilter('selected-casing', selectedFilter(selectedLineId) as FilterSpecification)
    map.setFilter('selected-tracks', selectedFilter(selectedLineId) as FilterSpecification)
    map.setFilter('existing-station-labels', ['all', is('kind', 'existing'), ['!=', ['get', 'id'], selectedExistingStationId ?? '__none__']])
  }
  const applyView = (map: MapInstance) => {
    if (!map.getLayer('virtual-stations')) return
    const { stationNameMode = 'all', viewing = false, selected, selectedExistingStationId } = latest.current
    const visibility = (id: string, show: boolean) => map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none')
    for (const id of ['vertices', 'curve-controls', 'curve-guide-lines', 'virtual-station-hit', 'selected-casing', 'selected-tracks', 'selected-virtual-casing', 'selected-virtual-segment', 'selected-existing-station', 'proposal-reference-line']) visibility(id, !viewing)
    visibility('existing-station-labels', stationNameMode === 'all')
    visibility('selected-existing-station-label', stationNameMode !== 'hidden')
    visibility('virtual-station-labels', stationNameMode === 'all')
    visibility('branch-station-labels', stationNameMode === 'all')
    visibility('selected-virtual-station-label', stationNameMode === 'selected')
    setData(map, 'edit-preview', EMPTY)
    map.setFilter('selected-virtual-station-label', ['all', is('kind', 'station'), ['!=', ['get', 'inactive'], true], ['==', ['get', 'index'], selected?.kind === 'station' ? selected.index : -1]])
    map.setFilter('existing-station-labels', ['all', is('kind', 'existing'), ['!=', ['get', 'id'], selectedExistingStationId ?? '__none__']])
    for (const [id, text] of backgroundText.current) if (map.getLayer(id)) map.setLayoutProperty(id, 'text-field', stationNameMode === 'hidden' ? '' : text)
  }
  const refreshScenario = (map: MapInstance) => {
    refreshAnchorMarker(map, routeColor(latest.current.scenario.routes[0]))
    setData(map, 'proposal-reference', proposalReferenceFeatures(latest.current.scenario))
    setData(map, 'scenario-lines', scenarioLineFeatures(latest.current.scenario))
    setData(map, 'scenario-points', scenarioPointFeatures(latest.current.scenario))
    setData(map, 'curve-guides', scenarioControlGuides(latest.current.scenario))
    setData(map, 'selected-scenario-segment', selectedScenarioSegmentFeature(latest.current.scenario, selectedSegmentIndex(latest.current.scenario.routes[0], latest.current.selected)))
  }

  const loadBackground = (map: MapInstance, theme: Theme) => {
    const request = ++styleRequest.current
    fetchMapStyle(theme)
      .then(style => { if (request === styleRequest.current && props.mapRef.current === map) map.setStyle(style, { diff: false }) })
      .catch(() => { if (request === styleRequest.current) latest.current.onMessage('지도 배경을 읽지 못했습니다. 편집 데이터는 유지됩니다.') })
  }

  useEffect(() => {
    if (!containerRef.current) return
    maplibregl.setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-gl-worker.mjs`)
    const theme = latest.current.theme
    const map = new maplibregl.Map({ container: containerRef.current, style: blankStyle(theme), center: [126.972, 37.555], zoom: 12.7, attributionControl: false, doubleClickZoom: false })
    props.mapRef.current = map
    map.on('movestart', event => { if ((event as { originalEvent?: unknown }).originalEvent) userMoved.current = true })
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new OneLineAttribution(EDITOR_MAP_ATTRIBUTION), 'bottom-right')
    // 테마를 바꾸면 setStyle 이 사용자 레이어를 지우므로 스타일이 올 때마다 다시 올린다.
    map.on('style.load', () => { backgroundText.current.clear(); for (const layer of map.getStyle().layers) if (layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined) backgroundText.current.set(layer.id, layer.layout['text-field']); addOverlay(map, latest.current.theme, routeColor(latest.current.scenario.routes[0])); refreshBaseline(map); applySelection(map); refreshScenario(map); applyView(map) })
    loadBackground(map, theme)
    // setStyle ~ style.load 사이에는 사용자 레이어가 없으므로 조회 전에 확인한다.
    const hitEditPoints = (point: maplibregl.PointLike) => EDIT_LAYERS.every(id => map.getLayer(id)) ? map.queryRenderedFeatures(point, { layers: EDIT_LAYERS }).filter(feature => !feature.properties?.inactive && feature.properties?.section === editSectionKey(latest.current.scenario)) : []
    // 같은 노선의 다른 구간(본선·분기, #99)은 branchId 를 가진다. 편집 대상은 branchId 없는 routes[0] 선뿐이다.
    const isActiveSection = (feature: maplibregl.MapGeoJSONFeature) => feature.properties?.id === latest.current.scenario.routes[0].id && feature.properties?.branchId === undefined
    const hitOtherSection = (point: maplibregl.PointLike) => {
      const layers = ['virtual-casing', 'virtual-line', 'branch-stations'].filter(id => map.getLayer(id))
      return layers.length ? map.queryRenderedFeatures(point, { layers }).find(feature => feature.properties?.branchId !== undefined && !feature.properties?.inactive && (feature.properties?.id ?? feature.properties?.routeId) === latest.current.scenario.routes[0].id) : undefined
    }
    const hitExistingStation = (point: maplibregl.PointLike) => {
      const layers = ['selected-existing-station', 'selected-existing-station-label', 'existing-stations', 'existing-station-labels'].filter(id => map.getLayer(id))
      return layers.length ? map.queryRenderedFeatures(point, { layers })[0] : undefined
    }
    map.on('mousemove', event => {
      const point: Coordinate = [event.lngLat.lng, event.lngLat.lat]
      const current = latest.current
      if (!current.viewing && !drag.current && current.mode === 'station') {
        const preview = stationPreview(current.scenario.routes[0], point, event.point, coordinate => map.project(coordinate))
        setData(map, 'edit-preview', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { label: preview.label, color: current.scenario.routes[0].color ?? '#004A85' }, geometry: { type: 'Point', coordinates: preview.coordinate } }] })
      } else if (!current.viewing && !drag.current && current.mode === 'draw' && map.getLayer('virtual-line') && map.queryRenderedFeatures(event.point, { layers: ['virtual-casing', 'virtual-line'] }).some(isActiveSection)) {
        const projection = projectToSegments(routeSegments(current.scenario.routes[0]), point)
        if (projection) setData(map, 'edit-preview', { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { label: '앵커 추가', color: current.scenario.routes[0].color ?? '#004A85' }, geometry: { type: 'Point', coordinates: projection.coordinate } }] })
      } else setData(map, 'edit-preview', EMPTY)
      if (!latest.current.viewing && drag.current && (dragHasMoved.current || clickGuard.current.pastThreshold(event.point))) {
        if (!dragHasMoved.current) { latest.current.onDragStart(); dragHasMoved.current = true }
        latest.current.onDrag(drag.current, point, screenNearTest(coordinate => map.project(coordinate), event.point, 14))
      }
    })
    map.on('mouseout', () => setData(map, 'edit-preview', EMPTY))
    const finishDrag = () => {
      if (drag.current) { clickGuard.current.finishDrag(dragHasMoved.current); latest.current.onDragEnd() }
      drag.current = null; dragHasMoved.current = false; map.dragPan.enable()
    }
    map.on('mouseup', finishDrag)
    window.addEventListener('mouseup', finishDrag)
    window.addEventListener('blur', finishDrag)
    map.on('mousedown', event => {
      clickGuard.current.startGesture(event.point)
      if (latest.current.viewing || latest.current.mode !== 'select') return
      if (event.originalEvent.button !== 0) return
      const hit = pickEditHit(hitEditPoints(event.point), event.point, coordinate => map.project(coordinate), event.originalEvent.shiftKey)
      if (hit) {
        const props = hit.properties as { kind: 'station' | 'vertex' | 'control'; index: number; handle?: number }
        drag.current = { kind: props.kind, index: Number(props.index), ...(props.handle !== undefined && { handle: Number(props.handle) }) }
        latest.current.onSelect(drag.current)
      } else {
        // 기존 역 클릭은 그대로 두고, 가상 선 몸통만 전체 이동 대상으로 잡는다.
        // 분기는 첫 점이 분기역에 고정돼 통째로 옮길 수 없으므로 몸통 끌기 대상에서 뺀다(#99).
        if (sectionBranchId(latest.current.scenario) || hitExistingStation(event.point) || !map.getLayer('virtual-line') || !map.queryRenderedFeatures(event.point, { layers: ['virtual-casing', 'virtual-line'] }).some(isActiveSection)) return
        drag.current = { kind: 'route', origin: [event.lngLat.lng, event.lngLat.lat] }
      }
      dragHasMoved.current = false
      map.dragPan.disable()
      event.preventDefault()
    })
    map.on('click', event => {
      if (clickGuard.current.consumeClick()) return
      if (drag.current) return
      const current = latest.current
      if (current.viewing) return
      const point: Coordinate = [event.lngLat.lng, event.lngLat.lat]
      if (current.mode === 'draw') {
        const vertex = hitEditPoints(event.point).find(hit => hit.properties?.kind === 'vertex')
        if (vertex) { current.onSelect({ kind: 'vertex', index: Number(vertex.properties?.index) }); return }
        const line = map.getLayer('virtual-line') && map.queryRenderedFeatures(event.point, { layers: ['virtual-casing', 'virtual-line'] }).some(isActiveSection)
        const index = line ? nearestRouteSegment(current.scenario.routes[0], point) : null
        if (index !== null && current.onInsertAnchor) current.onInsertAnchor(index, point)
        else current.onAddVertex(point)
      }
      else if (current.mode === 'station') current.onAddStation(point, screenNearTest(coordinate => map.project(coordinate), event.point), screenNearTest(coordinate => map.project(coordinate), event.point, 14))
      else if (current.mode === 'connect') {
        const other = map.getLayer('virtual-stations') ? map.queryRenderedFeatures(event.point, { layers: ['virtual-station-hit', 'virtual-stations'] }).find(hit => hit.properties?.inactive) : undefined
        if (other && current.onConnectVirtual) { current.onConnectVirtual(String(other.properties?.routeId), String(other.properties?.stationId)); return }
        const hit = hitExistingStation(event.point)
        const id = hit?.properties?.id as string | undefined
        if (id) current.onConnect(id, String(hit?.properties?.name ?? '기존 역'))
        else current.onMessage('지도에서 연결할 기존 역을 클릭해 주세요.')
      } else if (!hitEditPoints(event.point).length) {
        const other = map.getLayer('virtual-stations') ? map.queryRenderedFeatures(event.point, { layers: ['virtual-station-hit', 'virtual-stations'] }).find(hit => hit.properties?.inactive) : undefined
        if (other && current.onSelectVirtualStation) { current.onSelectVirtualStation(String(other.properties?.routeId), String(other.properties?.stationId)); return }
        const id = hitExistingStation(event.point)?.properties?.id as string | undefined
        if (id) current.onSelectExistingStation(id)
        else if (map.getLayer('virtual-line') && map.queryRenderedFeatures(event.point, { layers: ['virtual-casing', 'virtual-line'] }).some(isActiveSection)) {
          const index = nearestRouteSegment(current.scenario.routes[0], point)
          current.onSelect(index === null ? null : { kind: 'segment', index })
        } else if (hitOtherSection(event.point) && current.onSelectBranch) {
          const branchId = String(hitOtherSection(event.point)!.properties?.branchId)
          current.onSelectBranch(branchId === TRUNK_SECTION_ID ? null : branchId)
        } else {
          const otherLine = map.getLayer('virtual-line') ? map.queryRenderedFeatures(event.point, { layers: ['virtual-casing', 'virtual-line'] }).find(feature => feature.properties?.id !== current.scenario.routes[0].id) : undefined
          if (otherLine) current.onSelectRoute?.(String(otherLine.properties?.id))
          else { current.onSelect(null); current.onSelectExistingStation(null) }
        }
      }
    })
    map.on('error', event => {
      // 배경(스타일·타일) 오류일 때만 안내한다. 사용자 레이어 source 오류는 배경 실패가 아니다.
      const sourceId = (event as { sourceId?: string }).sourceId
      const background = sourceId ? !(SOURCES as readonly string[]).includes(sourceId) : /style|tile|fetch|load/i.test(String(event.error?.message ?? ''))
      if (background) latest.current.onMessage('지도 배경을 읽지 못했습니다. 편집 데이터는 유지됩니다.')
      else console.warn(event.error)
    })
    return () => { window.removeEventListener('mouseup', finishDrag); window.removeEventListener('blur', finishDrag); styleRequest.current++; map.remove(); props.mapRef.current = null }
    // The map is created once; latest props are read from a ref in event handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const firstTheme = useRef(true)
  useEffect(() => {
    if (firstTheme.current) { firstTheme.current = false; return }
    const map = props.mapRef.current
    if (map) loadBackground(map, props.theme)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.theme])

  useEffect(() => {
    const map = props.mapRef.current
    if (map?.getSource('baseline-lines')) refreshBaseline(map)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.baseline, props.visible, props.soloLineId, props.mapRef])

  useEffect(() => {
    const map = props.mapRef.current
    if (map?.getSource('baseline-lines')) {
      applySelection(map)
      setData(map, 'selected-existing-point', selectedBaselinePointFeature(props.baseline, props.selectedExistingStationId, props.soloLineId ?? null, stationTrackIndexRef.current))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedLineId, props.selectedExistingStationId, props.soloLineId, props.mapRef])

  useEffect(() => {
    const map = props.mapRef.current
    if (props.viewing && drag.current) { latest.current.onDragEnd(); drag.current = null; dragHasMoved.current = false; clickGuard.current.finishDrag(true); map?.dragPan.enable() }
    if (map?.getSource('baseline-lines')) { applySelection(map); applyView(map) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.stationNameMode, props.mode, props.viewing, props.selected, props.selectedExistingStationId, props.selectedLineId, props.mapRef])

  // 기준망 범위(coverage.bbox)가 정해지면 그 범위로 처음 한 번만 이동한다(사용자가 이미 움직였으면 건드리지 않는다).
  const bbox = props.baseline.coverage?.bbox
  useEffect(() => {
    const map = props.mapRef.current
    if (!map || !bbox || viewApplied.current) return
    viewApplied.current = true
    if (userMoved.current) return
    const view = initialView(bbox)
    if (view.kind === 'bounds') map.fitBounds([[view.bounds[0], view.bounds[1]], [view.bounds[2], view.bounds[3]]], { padding: 60, maxZoom: 15, animate: false })
    else map.jumpTo({ center: view.center, zoom: view.zoom })
  }, [bbox, props.mapRef])

  useEffect(() => {
    const map = props.mapRef.current
    if (map?.getSource('scenario-lines')) refreshScenario(map)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.scenario, props.selected, props.mapRef])

  return <div className={`map-wrap mode-${props.viewing ? 'select' : props.mode}`}><div ref={containerRef} className="map"/></div>
}

/**
 * 한 줄 지도 출처 컨트롤(#101). MapLibre 접이식 출처와 같은 클래스·동작(ⓘ 버튼으로 펼치고 접기)을 쓰되,
 * 배경 타일의 출처를 다시 덧붙이지 않고 지정한 한 줄만 보인다.
 */
export class OneLineAttribution implements maplibregl.IControl {
  private container: HTMLElement | null = null
  constructor(private readonly html: string) {}
  onAdd(): HTMLElement {
    const container = document.createElement('details')
    container.className = 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact'
    container.dataset.control = 'attribution'
    container.innerHTML = `<summary class="maplibregl-ctrl-attrib-button" title="지도 출처" aria-label="지도 출처"></summary><div class="maplibregl-ctrl-attrib-inner">${this.html}</div>`
    container.addEventListener('toggle', () => container.classList.toggle('maplibregl-compact-show', (container as HTMLDetailsElement).open))
    this.container = container
    return container
  }
  onRemove() { this.container?.remove(); this.container = null }
}
