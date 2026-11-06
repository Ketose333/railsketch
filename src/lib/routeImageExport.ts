import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, Map as MapInstance, StyleSpecification } from 'maplibre-gl'
import type { Baseline } from './baseline'
import { baselineLineFeatures, baselinePointFeatures, scenarioLineFeatures, scenarioPointFeatures, type Visibility } from './mapFeatures'
import { cardLayout, cardLegendLayout, CARD_FONTS, drawRouteCard, exportScopeBlockReason, exportScopeBounds, exportScopeRoutes, MAP_ATTRIBUTION, presetSize, routeImageFilename, routeLengthKm, SITE_NAME, SITE_URL, type CardInfo, type ExportFormat, type ExportMode, type ExportScope, type PlacedLegend, type PresetId, type Size } from './routeImage'
import { schematicLayout } from './schematicLayout'
import { diagramLineName, EXPRESS_LOCAL_TEXT, schematicStations, terminalBadgeLines, transferBadges, virtualTransferBadges } from './diagramGrammar'
import { profileIsStale, profileLabel, profileStopIds } from './operationsAnalysis'
import { drawSchematicCard } from './schematicImage'
import { SCHEMATIC_ATTRIBUTION, SCHEMATIC_LABEL, SCHEMATIC_LEGEND_TEXTS } from './diagramDraw'
import { networkSchematicLayout, networkTopology } from './networkSchematic'
import { drawNetworkSchematicCard } from './networkSchematicImage'
import { textFreeStyle, type StationNameMode } from './editorView'
import { routeColor } from './scenario'
import { CARD_RAIL_CASING_WIDTH, CARD_RAIL_LINE_WIDTH, CARD_STATION_LABEL_GAP, CARD_STATION_RADIUS, fetchMapStyle, RAIL_LINE_LAYOUT, stationCirclePaint, THEME_PAINT, virtualStationCirclePaint, type Theme } from './theme'
import type { Coordinate, Scenario } from '../types'
import { cardRasterMapSettings, cardRasterPoint, createCardRaster, downsampleCardRaster, releaseCardCanvas, smoothCardContext, type CardRaster } from './cardRaster'
import { SvgScene } from './svgScene'
import { embedSvgFonts } from './svgFonts'
import { drawSvgRaster } from './svgRaster'

/**
 * 노선 이미지 내보내기(#65)의 브라우저 부분: 화면 밖에 카드 지도 칸 크기의 임시 지도를 만들어 그 지도만
 * preserveDrawingBuffer 로 그린 뒤 캡처한다. 사용자가 보고 있는 지도는 움직이지도, 설정이 바뀌지도 않는다.
 */

export const CAPTURE_TIMEOUT_MS = 25000
export const CAPTURE_TIMEOUT_MESSAGE = '지도 타일을 제때 읽지 못했습니다. 네트워크를 확인하고 잠시 뒤 다시 시도해 주세요.'
export const CAPTURE_TILE_ERROR_MESSAGE = '배경 지도 일부를 읽지 못해 이미지를 만들지 않았습니다. 잠시 뒤 다시 시도해 주세요.'

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const CARD_SOURCES = ['card-baseline-lines', 'card-baseline-points', 'card-route', 'card-stations'] as const
const is = (key: string, value: string | boolean): ExpressionSpecification => ['==', ['get', key], value]

export type CardMapData = { theme: Theme; includeBaseline: boolean; baselineLines: GeoJSON.FeatureCollection; baselinePoints: GeoJSON.FeatureCollection; route: GeoJSON.FeatureCollection; stations: GeoJSON.FeatureCollection }

/** 정차역 원의 바깥 반지름(CSS px, 테두리 포함). 역명은 이만큼 떨어뜨려 놓는다. */
export const CARD_STATION_DOT_CSS = CARD_STATION_LABEL_GAP
export const CARD_TRANSFER_RADIUS = CARD_STATION_RADIUS + 1
export const CARD_TRANSFER_RING = Math.max(3, Math.round(CARD_TRANSFER_RADIUS * .47))
export const CARD_TRANSFER_DOT_CSS = CARD_TRANSFER_RADIUS + CARD_TRANSFER_RING

/** linked: 가상 환승 또는 기존 역 연결. 노선도 문법(#93)처럼 흰 원+검은 테와 굵은 역명으로 그린다. */
export type CardMapStation = { name: string; coordinate: Coordinate; selected: boolean; linked: boolean }
export type CardMapStationData = { features: GeoJSON.FeatureCollection; stations: CardMapStation[] }

/** 카드의 피처·투영 좌표·역명을 같은 집합에서 읽는다. 전체망에서만 명시된 환승 그룹을 하나로 묶는다. */
export function cardMapStationData(scenario: Scenario, scope: ExportScope = 'route', selectedStationIndex: number | null = null): CardMapStationData {
  const scopedScenario = { ...scenario, routes: exportScopeRoutes(scenario, scope) }
  const activeRouteId = scenario.routes[0]?.id
  const features: GeoJSON.Feature[] = [], stations: CardMapStation[] = []
  const groups = new Map<string, number>()
  for (const feature of scenarioPointFeatures(scopedScenario).features) {
    if (feature.properties?.kind !== 'station' || feature.geometry.type !== 'Point') continue
    const properties = feature.properties
    const selected = properties.routeId === activeRouteId && properties.index === selectedStationIndex
    const interchangeId = scope === 'network' && typeof properties.interchangeId === 'string' ? properties.interchangeId : null
    const existing = interchangeId ? groups.get(interchangeId) : undefined
    const source = scopedScenario.routes.find(item => item.id === properties.routeId)?.stations[properties.index as number]
    const linked = !!properties.interchange || !!source?.connectsToStationId
    if (existing !== undefined) {
      stations[existing].selected ||= selected
      if (linked && !stations[existing].linked) { stations[existing].linked = true; features[existing] = { ...features[existing], properties: { ...features[existing].properties, linked: true } } }
      continue
    }
    if (interchangeId) groups.set(interchangeId, stations.length)
    features.push({ ...feature, properties: { ...properties, linked } })
    stations.push({ name: String(properties.name ?? ''), coordinate: [feature.geometry.coordinates[0], feature.geometry.coordinates[1]], selected, linked })
  }
  return { features: { type: 'FeatureCollection', features }, stations }
}

/** 카드 지도 위 레이어: 흐린 기준망(선택) + 가상 노선(테마 테두리, 노선색) + 정차역 원. */
export function addCardOverlay(map: MapInstance, data: CardMapData) {
  const paint = THEME_PAINT[data.theme]
  const color: ExpressionSpecification = ['get', 'color']
  for (const id of CARD_SOURCES) map.addSource(id, { type: 'geojson', data: EMPTY })
  if (data.includeBaseline) {
    map.addLayer({ id: 'card-unassigned', type: 'line', source: 'card-baseline-lines', filter: ['all', is('kind', 'track'), is('assigned', false)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': CARD_RAIL_LINE_WIDTH * 0.5, 'line-opacity': 0.25 } })
    map.addLayer({ id: 'card-tracks', type: 'line', source: 'card-baseline-lines', filter: ['all', is('kind', 'track'), is('assigned', true)], layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': CARD_RAIL_LINE_WIDTH, 'line-offset': ['*', ['get', 'slot'], CARD_RAIL_LINE_WIDTH], 'line-opacity': 0.42 } })
    map.addLayer({ id: 'card-lines', type: 'line', source: 'card-baseline-lines', filter: is('kind', 'line'), layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': CARD_RAIL_LINE_WIDTH, 'line-opacity': 0.35 } })
    map.addLayer({ id: 'card-baseline-stations', type: 'circle', source: 'card-baseline-points', paint: { ...stationCirclePaint(data.theme, { radius: CARD_STATION_RADIUS }), 'circle-opacity': 0.45, 'circle-stroke-opacity': 0.45 } })
  }
  map.addLayer({ id: 'card-route-casing', type: 'line', source: 'card-route', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.casing, 'line-opacity': Math.max(0.5, paint.casingOpacity), 'line-width': CARD_RAIL_CASING_WIDTH } })
  map.addLayer({ id: 'card-route', type: 'line', source: 'card-route', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': CARD_RAIL_LINE_WIDTH } })
  // 노선도 문법(#93, diagramDraw.drawSchematicStation): 환승·기존 역 연결은 흰 원+검은 테(어두운 테마는 바깥 흰 테), 일반역은 흰 원+노선색 테.
  if (data.theme === 'dark') map.addLayer({ id: 'card-transfer-halo', type: 'circle', source: 'card-stations', filter: is('linked', true), paint: { 'circle-radius': CARD_TRANSFER_RADIUS + CARD_TRANSFER_RING, 'circle-opacity': 0, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 } })
  map.addLayer({ id: 'card-transfer-ring', type: 'circle', source: 'card-stations', filter: is('linked', true), paint: { 'circle-radius': CARD_TRANSFER_RADIUS, 'circle-color': '#ffffff', 'circle-opacity': ['case', ['==', ['get', 'onLine'], false], 0, 1], 'circle-stroke-color': '#000000', 'circle-stroke-width': CARD_TRANSFER_RING } })
  // 역명은 지도 글리프(Noto Sans) 대신 카드 2D 캔버스에 Pretendard 로 그린다(drawRouteCard).
  map.addLayer({ id: 'card-stations', type: 'circle', source: 'card-stations', filter: is('linked', false), paint: { ...virtualStationCirclePaint(data.theme, { radius: CARD_STATION_RADIUS }), 'circle-color': '#ffffff' } })
  const set = (id: typeof CARD_SOURCES[number], value: GeoJSON.FeatureCollection) => (map.getSource(id) as maplibregl.GeoJSONSource).setData(value)
  if (data.includeBaseline) { set('card-baseline-lines', data.baselineLines); set('card-baseline-points', data.baselinePoints) }
  set('card-route', data.route)
  set('card-stations', data.stations)
}

/** 지도 칸 안쪽 여백(CSS px). 끝 역의 역명(역 아래쪽)이 잘리지 않도록 아래를 조금 더 둔다. */
export function cardMapPadding(minSide: number) {
  const side = Math.round(Math.min(72, Math.max(24, minSide * 0.14)))
  return { top: side, right: side, bottom: side + 14, left: side }
}

/** 카드 배경 지도: 큰 지명(시·도·나라)은 노선과 겹쳐 읽기 어려우므로 뺀다. 원본 스타일은 바꾸지 않는다. */
export function cardBaseStyle(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.filter(layer => !(layer.type === 'symbol' && /^(?:place|label)_(?:city|state|country)/.test(layer.id))) }
}

export type CaptureOptions = { style: StyleSpecification; size: Size; pixelRatio: number; bounds: [number, number, number, number]; setup: (map: MapInstance) => void; timeoutMs?: number; signal?: AbortSignal; project?: Coordinate[] }
/** canvas: 지도 칸 크기 그림. points: project 로 준 좌표의 그림 안 위치(화면 px, 그림 왼쪽 위 기준). */
export type CaptureResult = { canvas: HTMLCanvasElement; points: { x: number; y: number }[] }

export const EXPORT_DEADLINE_MS = 30000
export const EXPORT_DEADLINE_MESSAGE = '이미지를 30초 안에 만들지 못했습니다. 네트워크를 확인하고 다시 시도해 주세요.'
const CANCELLED_MESSAGE = '이미지 만들기를 취소했습니다.'
class ExportCancelled extends Error { constructor(message = CANCELLED_MESSAGE) { super(message); this.name = 'ExportCancelled' } }
/** 사용자가 취소한 경우(시간 초과는 아님). */
export const isCancelled = (error: unknown) => error instanceof ExportCancelled

/** 중단 신호의 이유를 사용자 오류로 바꾼다(시간 초과는 그 안내, 그 밖은 취소). */
function abortError(signal: AbortSignal): Error {
  const reason = signal.reason
  return reason instanceof Error && reason.name === 'TimeoutError' ? Error(reason.message) : new ExportCancelled()
}

/** 신호가 끊기면 즉시 거절한다. 원래 작업은 계속될 수 있지만 그 결과는 버린다. */
export function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(abortError(signal))
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal))
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(value => { signal.removeEventListener('abort', onAbort); resolve(value) }, error => { signal.removeEventListener('abort', onAbort); reject(error) })
  })
}

/** 작업 전체를 하나의 마감 시간으로 감싼다. 마감이 지나면 controller 를 TimeoutError 로 끊는다. */
export async function withDeadline<T>(task: (signal: AbortSignal) => Promise<T>, ms: number, controller = new AbortController()): Promise<T> {
  const timeout = new Error(EXPORT_DEADLINE_MESSAGE)
  timeout.name = 'TimeoutError'
  const timer = setTimeout(() => controller.abort(timeout), ms)
  try { return await abortable(task(controller.signal), controller.signal) }
  finally { clearTimeout(timer) }
}

/** 화면 밖 임시 지도를 정확히 size(화면 px)로 그리고, 모든 타일이 올라온(idle) 뒤 render 콜백 안에서 복사한다. 중단되면 지도를 바로 정리한다. */
export function captureMap({ style, size, pixelRatio, bounds, setup, timeoutMs = CAPTURE_TIMEOUT_MS, signal, project = [] }: CaptureOptions): Promise<CaptureResult> {
  if (signal?.aborted) return Promise.reject(abortError(signal))
  const container = document.createElement('div')
  const cssWidth = size.width / pixelRatio
  const cssHeight = size.height / pixelRatio
  Object.assign(container.style, { position: 'fixed', left: '-30000px', top: '0', width: `${cssWidth}px`, height: `${cssHeight}px`, pointerEvents: 'none' })
  container.setAttribute('aria-hidden', 'true')
  document.body.appendChild(container)
  let map: MapInstance | null = null
  return new Promise<CaptureResult>((resolve, reject) => {
    let done = false
    const onAbort = () => finish(abortError(signal!))
    const finish = (error: Error | null, result?: CaptureResult) => {
      if (done) { releaseCardCanvas(result?.canvas); return }
      done = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      try { map?.remove() } catch { /* 이미 정리됨 */ }
      container.remove()
      if (error) reject(error)
      else resolve(result!)
    }
    const timer = setTimeout(() => finish(Error(CAPTURE_TIMEOUT_MESSAGE)), timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    try {
      map = new maplibregl.Map({
        container, style: cardBaseStyle(style), bounds, fitBoundsOptions: { padding: cardMapPadding(Math.min(cssWidth, cssHeight)), maxZoom: 15 },
        interactive: false, attributionControl: false, pixelRatio, fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true },
      })
    } catch (error) { finish(error instanceof Error ? error : Error('지도를 만들지 못했습니다.')); return }
    const instance = map
    instance.on('error', event => {
      const sourceId = (event as { sourceId?: string }).sourceId
      if (sourceId && (CARD_SOURCES as readonly string[]).includes(sourceId)) return
      finish(Error(CAPTURE_TILE_ERROR_MESSAGE))
    })
    instance.on('load', () => {
      if (done) return
      try { setup(instance) } catch (error) { finish(error instanceof Error ? error : Error('지도 레이어를 만들지 못했습니다.')); return }
      instance.once('idle', () => {
        if (done) return
        if (!instance.areTilesLoaded()) { finish(Error(CAPTURE_TILE_ERROR_MESSAGE)); return }
        instance.once('render', () => {
          if (done) return
          let copy: HTMLCanvasElement | null = null
          try {
            const source = instance.getCanvas()
            copy = document.createElement('canvas')
            copy.width = size.width
            copy.height = size.height
            const ctx = copy.getContext('2d')
            if (!ctx) throw Error('이미지 캔버스를 만들지 못했습니다.')
            smoothCardContext(ctx)
            ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, size.width, size.height)
            // CSS 좌표를 실제 지도 버퍼 크기에 맞춘다. 배율이 소수여도 역 원 중심과 일치한다(#69).
            const actual = canvasCssSize(source, pixelRatio, { width: cssWidth, height: cssHeight })
            const points = project.map(coordinate => mapPointToImage(instance.project(coordinate), actual, size))
            finish(null, { canvas: copy, points })
          } catch (error) {
            releaseCardCanvas(copy)
            finish(error instanceof Error ? error : Error('지도를 캡처하지 못했습니다.'))
          }
        })
        instance.triggerRepaint()
      })
    })
  })
}

/**
 * 지도 캔버스 그림 px 기준의 CSS 크기(캔버스 크기 / pixelRatio).
 * 배율이 소수면 size/pixelRatio 는 소수인데, 브라우저는 정수 clientWidth 로 지도를 투영하고 캔버스를 올림해 만든다.
 * 그 캔버스를 카드 크기로 늘여 그리므로, 투영 좌표도 같은 캔버스 크기로 환산해야 원 중심과 맞는다(#69).
 */
export function canvasCssSize(canvas: { width: number; height: number }, pixelRatio: number, fallback: Size): Size {
  return canvas.width > 0 && canvas.height > 0 ? { width: canvas.width / pixelRatio, height: canvas.height / pixelRatio } : fallback
}

/** 지도 컨테이너 CSS 좌표를 캡처 그림 좌표로 바꾼다(가로·세로 비율을 따로 적용). */
export function mapPointToImage(point: { x: number; y: number }, css: Size, image: Size): { x: number; y: number } {
  return { x: point.x * image.width / css.width, y: point.y * image.height / css.height }
}

/** 카드 글자에 쓰는 웹폰트(남산체 제목·Pretendard 본문)의 필요한 글자 조각을 받아 둔다. */
export async function loadCardFonts(info: CardInfo, sizes: { title: number; body: number; label: number }, stationNames: string[] = []) {
  if (typeof document === 'undefined' || !document.fonts) return
  const body = [SITE_NAME, SITE_URL, MAP_ATTRIBUTION, ...stationNames].join(' ')
  await Promise.allSettled([
    document.fonts.load(`800 ${sizes.title}px ${CARD_FONTS.display}`, info.routeName),
    ...[500, 600, 700].map(weight => document.fonts.load(`${weight} ${sizes.body}px ${CARD_FONTS.body}`, `${info.routeName} ${body}`)),
    ...[500, 700].map(weight => document.fonts.load(`${weight} ${sizes.label}px ${CARD_FONTS.body}`, stationNames.join(' ') || '역')),
  ])
  await document.fonts.ready
}

export type ExportRequest = {
  /** @deprecated 기존 호출 호환용. 시나리오 이름은 이미지에 출력하지 않는다. */
  includeScenarioName?: boolean
  scenario: Scenario; baseline: Baseline; visible: Visibility; soloLineId: string | null; theme: Theme
  preset: PresetId; viewport: Size; includeBaseline: boolean; mode?: ExportMode; format?: ExportFormat; scope?: ExportScope; stationNameMode?: StationNameMode; selectedStationIndex?: number | null
}
export type ExportResult = { blob: Blob; filename: string; size: Size }

/** 최종 치수의 캔버스만 PNG로 인코딩하고, 실패·취소·완료 모두 축소용 버퍼를 해제한다. */
async function rasterPng(raster: CardRaster, signal?: AbortSignal): Promise<Blob> {
  let canvas: HTMLCanvasElement | null = null
  try {
    if (signal?.aborted) throw abortError(signal)
    canvas = downsampleCardRaster(raster)
    if (canvas !== raster.canvas) releaseCardCanvas(raster.canvas)
    const blob = await abortable(new Promise<Blob | null>(resolve => canvas!.toBlob(resolve, 'image/png')), signal)
    if (!blob) throw Error('PNG 파일을 만들지 못했습니다.')
    return blob
  } finally { if (canvas !== raster.canvas) releaseCardCanvas(canvas) }
}

/**
 * 지도 PNG 또는 같은 벡터 장면의 노선도 SVG·PNG를 만든다. 실패하면 부분 이미지를 내지 않고 오류를 던진다.
 * signal 이 끊기면(취소·마감) 기다리던 단계에서 바로 멈추고 임시 지도를 정리한다.
 */
export async function exportRouteImage(request: ExportRequest, signal?: AbortSignal): Promise<ExportResult> {
  if (signal?.aborted) throw abortError(signal)
  const format = request.format ?? 'png'
  if (format !== 'png' && format !== 'svg') throw Error('지원하지 않는 이미지 형식입니다.')
  if (format === 'svg' && request.mode !== 'schematic') throw Error('SVG는 노선도에서만 저장할 수 있습니다. 지도는 PNG를 선택해 주세요.')
  const scope = request.scope ?? 'route'
  let routes = exportScopeRoutes(request.scenario, scope)
  const route = routes[0]
  const blocked = exportScopeBlockReason(request.scenario, scope, request.mode)
  if (blocked) throw Error(blocked)
  const size = presetSize(request.preset, request.viewport)
  let layout = cardLayout(size.width, size.height)
  // highlight 는 전체망과 같은 노선·배치를 쓰되 제목·색은 선택 노선, 범례 없이 선택 노선만 강조한다(#93).
  const highlight = scope === 'highlight'
  const network = scope === 'network' || highlight
  const allStations = routes.flatMap(item => item.stations)
  const stationData = request.mode === 'schematic' ? null : cardMapStationData(request.scenario, scope, request.selectedStationIndex ?? null)
  const stationCount = stationData?.stations.length ?? allStations.length
  const info: CardInfo = { routeName: network && !highlight ? '전체 가상망' : route.name, color: routeColor(route), stationCount, lengthKm: routes.reduce((total, item) => total + routeLengthKm(item.geometry.coordinates), 0), ...(network ? { routeCount: routes.length } : {}) }
  const prepareLegend = (ctx: CanvasRenderingContext2D): PlacedLegend[] => {
    if (!network || highlight) return []
    const fontSize = Math.max(12, Math.round(layout.metaSize * .85))
    ctx.font = `700 ${fontSize}px ${CARD_FONTS.body}`
    const legend = cardLegendLayout(routes.map(item => ({ id: item.id, name: item.name.trim() || '이름 없는 노선', color: routeColor(item) })), size.width - layout.pad * 2, fontSize, text => ctx.measureText(text).width, { markerSpace: layout.textX - layout.pad, itemGap: layout.sectionGap })
    layout = cardLayout(size.width, size.height, legend.rows)
    if (layout.map.height < layout.labelSize * 6) throw Error('노선 범례가 많아 이 이미지 크기에 담을 수 없습니다. 고해상도 또는 세로 이미지 크기를 선택해 주세요.')
    return legend.items
  }
  if (request.mode === 'schematic') {
    const topology = network ? networkTopology(routes) : null
    if (topology) {
      routes = routes.filter(item => topology.paths.some(path => path.id === item.id))
      info.stationCount = topology.nodes.length
      info.routeCount = routes.length
      info.excludedStationCount = topology.excludedStations
      info.excludedRouteCount = topology.excludedRoutes
      info.lengthKm = routes.reduce((total, item) => total + routeLengthKm(item.geometry.coordinates), 0)
      if (highlight) { info.stationCount = schematicStations(route).length; info.lengthKm = routeLengthKm(route.geometry.coordinates); delete info.routeCount }
    } else info.stationCount = schematicStations(route).length
    const stops = routes.flatMap(item => schematicStations(item))
    // 급행은 같은 물리 노선의 현재 운행 가정만 그린다. 오래된 가정은 재검토 전까지 표시하지 않는다.
    const express = network ? [] : (request.scenario.operationalStudy?.profiles ?? []).filter(profile => profile.routeId === route.id && profile.serviceKind === 'express' && !profileIsStale(profile, route)).map(profile => ({ name: profileLabel(profile), stopStationIds: profileStopIds(profile) }))
    const texts = [...routes.map(item => item.name), ...stops.map(stop => stop.name), ...stops.flatMap(stop => [...transferBadges(stop, request.baseline), ...(network ? [] : virtualTransferBadges(stop, route.id, request.scenario.routes))].flatMap(badge => [badge.text, diagramLineName(badge)])), SCHEMATIC_ATTRIBUTION, ...SCHEMATIC_LEGEND_TEXTS, ...routes.flatMap(item => terminalBadgeLines(item.name)), ...express.map(item => `~ ${item.name}`), EXPRESS_LOCAL_TEXT, '급행']
    await abortable(loadCardFonts(info, { title: layout.titleSize, body: layout.metaSize, label: layout.labelSize }, texts), signal)
    const measurement = document.createElement('canvas')
    let raster: CardRaster | null = null
    try {
      const native = measurement.getContext('2d')
      if (!native) throw Error('이미지 캔버스를 만들지 못했습니다.')
      const scene = new SvgScene(size, native), ctx = scene.context
      const legend = prepareLegend(ctx)
      const measure = (text: string, fontSize: number, weight = 700) => {
        ctx.font = `${weight} ${fontSize}px ${CARD_FONTS.body}`
        return ctx.measureText(text).width
      }
      if (network) drawNetworkSchematicCard(ctx, layout, info, request.theme, networkSchematicLayout(routes, request.baseline, layout.map, layout.labelSize, measure), legend, highlight ? route.id : null)
      else drawSchematicCard(ctx, layout, info, request.theme, schematicLayout(route, request.baseline, layout.map, layout.labelSize, measure, express, request.scenario.routes))
      const fonts = await abortable(embedSvgFonts(scene.texts, signal, format === 'svg'), signal)
      const svg = new Blob([scene.serialize(fonts)], { type: 'image/svg+xml' })
      releaseCardCanvas(measurement)
      const name = `${info.routeName}-${highlight ? '전체망-강조-' : ''}노선도`
      if (format === 'svg') return { blob: svg, filename: routeImageFilename(name, size, format), size }
      raster = createCardRaster(size)
      await abortable(drawSvgRaster(svg, raster, signal), signal)
      const blob = await rasterPng(raster, signal)
      return { blob, filename: routeImageFilename(name, size, format), size }
    } finally { releaseCardCanvas(measurement); releaseCardCanvas(raster?.canvas) }
  }
  const bounds = exportScopeBounds(request.scenario, scope)!
  const fetcher: typeof fetch = (input, init) => fetch(input, { ...init, signal })
  const [style] = await abortable(Promise.all([
    fetchMapStyle(request.theme, fetcher).catch(error => { if (signal?.aborted) throw error; throw Error('배경 지도 스타일을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.') }),
    loadCardFonts(info, { title: layout.titleSize, body: layout.metaSize, label: layout.labelSize }, [...routes.map(item => item.name), ...allStations.map(station => station.name)]),
  ]), signal)
  const raster = createCardRaster(size)
  let capture: CaptureResult | null = null
  try {
    const { ctx } = raster
    const legend = prepareLegend(ctx)
    const scopedScenario = { ...request.scenario, routes }
    const stations = stationData!.features
    capture = await captureMap({
      style: request.stationNameMode === 'hidden' ? textFreeStyle(style) : style,
      ...cardRasterMapSettings({ width: layout.map.width, height: layout.map.height }, layout.pixelRatio, raster.scale), bounds, signal,
      project: stationData!.stations.map(station => station.coordinate),
      setup: map => addCardOverlay(map, {
        theme: request.theme, includeBaseline: request.includeBaseline,
        baselineLines: request.includeBaseline ? baselineLineFeatures(request.baseline, request.visible, request.soloLineId) : EMPTY,
        baselinePoints: request.includeBaseline ? baselinePointFeatures(request.baseline, request.visible, request.soloLineId) : EMPTY,
        route: scenarioLineFeatures(scopedScenario), stations,
      }),
    })
    // 높은 해상도의 지도 점도 원래 카드 좌표로 돌려 역 원과 역명을 함께 스케일한다.
    const points = capture.points.map(point => cardRasterPoint(point, raster.scale))
    const nameMode = request.stationNameMode ?? 'all'
    const labels = stationData!.stations.map((station, index) => ({ name: station.name, x: layout.map.x + points[index].x, y: layout.map.y + points[index].y, selected: station.selected, linked: station.linked })).filter(label => nameMode === 'all' || (nameMode === 'selected' && label.selected))
    const hasTransfer = stationData!.stations.some(station => station.linked)
    drawRouteCard(ctx, layout, info, request.theme, capture.canvas, { labels, dotRadius: (hasTransfer ? CARD_TRANSFER_DOT_CSS : CARD_STATION_DOT_CSS) * layout.pixelRatio, legend, labelColor: SCHEMATIC_LABEL[request.theme] })
    releaseCardCanvas(capture.canvas)
    const blob = await rasterPng(raster, signal)
    return { blob, filename: routeImageFilename(info.routeName, size), size }
  } finally { releaseCardCanvas(capture?.canvas); releaseCardCanvas(raster.canvas) }
}

/** Blob 을 파일로 내려받게 한다(임시 URL 은 곧 해제). */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
