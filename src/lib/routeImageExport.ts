import * as maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, Map as MapInstance, StyleSpecification } from 'maplibre-gl'
import type { Baseline } from './baseline'
import { routeColor } from './scenario'
import type { Coordinate, Scenario } from '../types'

/**
 * 노선 이미지 내보내기의 브라우저 부분: 화면 밖에 카드 지도 칸 크기의 임시 지도를 만들어 그 지도만
 * preserveDrawingBuffer 로 그린 뒤 캡처한다. 사용자가 보고 있는 지도는 움직이지도, 설정이 바뀌지도 않는다.
 */

export const CAPTURE_TIMEOUT_MS = 25000
export const CAPTURE_TIMEOUT_MESSAGE = '지도 타일을 제때 읽지 못했습니다. 네트워크를 확인하고 잠시 뒤 다시 시도해 주세요.'
export const CAPTURE_TILE_ERROR_MESSAGE = '배경 지도 일부를 읽지 못해 이미지를 만들지 않았습니다. 잠시 뒤 다시 시도해 주세요.'

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const is = (key: string, value: string | boolean): ExpressionSpecification => ['==', ['get', key], value]


/** 정차역 원의 바깥 반지름(CSS px, 테두리 포함). 역명은 이만큼 떨어뜨려 놓는다. */
export const CARD_STATION_DOT_CSS = CARD_STATION_LABEL_GAP

export function addCardOverlay(map: MapInstance, data: CardMapData) {
  const paint = THEME_PAINT[data.theme]
  const color: ExpressionSpecification = ['get', 'color']
  for (const id of CARD_SOURCES) map.addSource(id, { type: 'geojson', data: EMPTY })
  if (data.includeBaseline) {
  }
  map.addLayer({ id: 'card-route-casing', type: 'line', source: 'card-route', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': paint.casing, 'line-opacity': Math.max(0.5, paint.casingOpacity), 'line-width': CARD_RAIL_CASING_WIDTH } })
  map.addLayer({ id: 'card-route', type: 'line', source: 'card-route', layout: RAIL_LINE_LAYOUT, paint: { 'line-color': color, 'line-width': CARD_RAIL_LINE_WIDTH } })
  // 역명은 지도 글리프(Noto Sans) 대신 카드 2D 캔버스에 Pretendard 로 그린다(drawRouteCard).
  const set = (id: typeof CARD_SOURCES[number], value: GeoJSON.FeatureCollection) => (map.getSource(id) as maplibregl.GeoJSONSource).setData(value)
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
            const source = instance.getCanvas()
            copy.width = size.width
            copy.height = size.height
            const ctx = copy.getContext('2d')
            ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, size.width, size.height)
            const actual = canvasCssSize(source, pixelRatio, { width: cssWidth, height: cssHeight })
            const points = project.map(coordinate => mapPointToImage(instance.project(coordinate), actual, size))
            finish(null, { canvas: copy, points })
        })
        instance.triggerRepaint()
      })
    })
  })
}

/**
 * 지도 캔버스 그림 px 기준의 CSS 크기(캔버스 크기 / pixelRatio).
 * 배율이 소수면 size/pixelRatio 는 소수인데, 브라우저는 정수 clientWidth 로 지도를 투영하고 캔버스를 올림해 만든다.
 * 그 캔버스를 카드 크기로 늘여 그리므로, 투영 좌표도 같은 캔버스 크기로 환산해야 원 중심과 맞는다.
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
  await Promise.allSettled([
    document.fonts.load(`800 ${sizes.title}px ${CARD_FONTS.display}`, info.routeName),
    ...[500, 600, 700].map(weight => document.fonts.load(`${weight} ${sizes.body}px ${CARD_FONTS.body}`, `${info.routeName} ${body}`)),
  ])
  await document.fonts.ready
}

export type ExportRequest = {
  scenario: Scenario; baseline: Baseline; visible: Visibility; soloLineId: string | null; theme: Theme
}
export type ExportResult = { blob: Blob; filename: string; size: Size }

/**
 * signal 이 끊기면(취소·마감) 기다리던 단계에서 바로 멈추고 임시 지도를 정리한다.
 */
export async function exportRouteImage(request: ExportRequest, signal?: AbortSignal): Promise<ExportResult> {
  if (blocked) throw Error(blocked)
  const size = presetSize(request.preset, request.viewport)
  if (request.mode === 'schematic') {
    await abortable(loadCardFonts(info, { title: layout.titleSize, body: layout.metaSize, label: layout.labelSize }, texts), signal)
        return ctx.measureText(text).width
  }
  const fetcher: typeof fetch = (input, init) => fetch(input, { ...init, signal })
  const [style] = await abortable(Promise.all([
    fetchMapStyle(request.theme, fetcher).catch(error => { if (signal?.aborted) throw error; throw Error('배경 지도 스타일을 읽지 못했습니다. 잠시 뒤 다시 시도해 주세요.') }),
  ]), signal)
      setup: map => addCardOverlay(map, {
        theme: request.theme, includeBaseline: request.includeBaseline,
        baselineLines: request.includeBaseline ? baselineLineFeatures(request.baseline, request.visible, request.soloLineId) : EMPTY,
      }),
    })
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
