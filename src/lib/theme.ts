import type { AddLayerObject, ExpressionSpecification, StyleSpecification } from 'maplibre-gl'

export type Theme = 'dark' | 'light'
export const THEME_STORAGE_KEY = 'railsketchTheme'
export const DEFAULT_THEME: Theme = 'dark'

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>
const browserStorage = (): StorageLike | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

/** 저장된 테마를 읽는다. 저장소가 없거나 막혀 있거나 값이 이상하면 기본(다크). */
export function loadTheme(storage: StorageLike | null = browserStorage()): Theme {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : DEFAULT_THEME
  } catch { return DEFAULT_THEME }
}

/** 테마 선택을 저장한다. 실패해도(사생활 보호 모드 등) 조용히 넘어간다. */
export function saveTheme(theme: Theme, storage: StorageLike | null = browserStorage()): boolean {
  try { storage?.setItem(THEME_STORAGE_KEY, theme); return !!storage } catch { return false }
}

/** OpenFreeMap 이 실제 제공하는 스타일. dark 는 무채색이라 남회색으로 다시 칠하고, light 는 positron 을 쓴다. */
export const MAP_STYLE_URL: Record<Theme, string> = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
}

export const MAP_BACKGROUND: Record<Theme, string> = { dark: '#12151c', light: '#eef0f3' }

/** 배경 스타일을 받기 전에도 기존 역명 심볼을 그릴 수 있도록 동일한 glyphs 경로를 둔다. */
export function blankStyle(theme: Theme): StyleSpecification {
  return { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: {}, layers: [{ id: 'background', type: 'background', paint: { 'background-color': MAP_BACKGROUND[theme] } }] }
}

/**
 * 기존 노선과 가상 노선이 함께 쓰는 노선 스타일(#59). 줌별 한 가닥 폭(px)이며,
 * 공유 선로는 이 폭만큼 좌우로 벌려 나란히 그린다. 선 폭·테두리·선택 강조·역 표시가 모두 여기서 나온다.
 */
export const LINE_WIDTH_STOPS: readonly (readonly [number, number])[] = [[11, 1.6], [13, 2.6], [15, 4], [17, 5.6]]
export const RAIL_LINE_LAYOUT = { 'line-cap': 'round', 'line-join': 'round' } as const
export const LINE_CASING_EXTRA_WIDTH = 1.8
export const CARD_RAIL_LINE_WIDTH = 2.4
export const CARD_RAIL_CASING_WIDTH = CARD_RAIL_LINE_WIDTH + LINE_CASING_EXTRA_WIDTH
export const STATION_RADIUS_STOPS: readonly (readonly [number, number])[] = [[11, 2.5], [15, 4.5]]
export const STATION_STROKE_WIDTH = 1.5
export const CARD_STATION_RADIUS = 4
export const CARD_STATION_LABEL_GAP = CARD_STATION_RADIUS + STATION_STROKE_WIDTH / 2
type WidthValue = number | ExpressionSpecification
/** 한 가닥 폭을 받아 줌 보간 식을 만든다. 모든 노선 레이어 폭이 이 함수를 거친다. */
export const zoomedWidth = (fn: (width: number) => WidthValue): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], ...LINE_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, fn(width)])] as ExpressionSpecification
/** 노선 한 가닥 폭(기존 물리 선로·노선 선형·가상 노선 공통). */
export const lineWidth = (): ExpressionSpecification => zoomedWidth(width => width)
/** 가상 노선은 기준망과 같은 폭을 쓴다. 구분은 선택 색과 편집 핸들로 한다. */
export const virtualLineWidth = (): ExpressionSpecification => lineWidth()
/** 노선 테두리 폭. count 는 나란히 그리는 가닥 수(가상 노선은 1). */
export const lineCasingWidth = (count: WidthValue): ExpressionSpecification => zoomedWidth(width => ['+', ['*', count, width], LINE_CASING_EXTRA_WIDTH] as ExpressionSpecification)
/** 선택 강조(기존 노선 선택·가상 구간 선택 공통). */
export const selectionWidth = (): ExpressionSpecification => zoomedWidth(width => width * 2.4)
export const selectionCasingWidth = (): ExpressionSpecification => zoomedWidth(width => width * 2.4 + 3)

export const THEME_PAINT = {
  dark: { casing: '#e2e8f0', casingOpacity: 0.22, stationFill: '#12151c', stationStroke: '#f8fafc', stationText: '#f8fafc', selection: '#ffffff', unassigned: 0.5 },
  light: { casing: '#ffffff', casingOpacity: 0.95, stationFill: '#ffffff', stationStroke: '#1f2937', stationText: '#1f2937', selection: '#111827', unassigned: 0.6 },
} as const

type CircleLayer = Extract<AddLayerObject, { type: 'circle' }>
type SymbolLayer = Extract<AddLayerObject, { type: 'symbol' }>
type StationCircleSize = { radius?: number; radiusScale?: number }
function stationRadius(size: StationCircleSize): number | ExpressionSpecification {
  if (size.radius !== undefined) return size.radius
  const scale = size.radiusScale ?? 1
  return ['interpolate', ['linear'], ['zoom'], ...STATION_RADIUS_STOPS.flatMap(([zoom, radius]) => [zoom, radius * scale])] as ExpressionSpecification
}
/** 정차역 circle(기존 역·가상 정차역 공통). */
export function stationCirclePaint(theme: Theme, size: StationCircleSize = {}): NonNullable<CircleLayer['paint']> {
  const paint = THEME_PAINT[theme]
  return { 'circle-radius': stationRadius(size), 'circle-color': paint.stationFill, 'circle-stroke-width': STATION_STROKE_WIDTH, 'circle-stroke-color': paint.stationStroke }
}
/**
 * 가상 정차역(#87). 모든 역의 테두리는 노선색이며, 선 밖 역(feature onLine=false)은 속이 빈 원으로 구별한다.
 */
export function virtualStationCirclePaint(theme: Theme, size: StationCircleSize = {}): NonNullable<CircleLayer['paint']> {
  const offLine: ExpressionSpecification = ['==', ['get', 'onLine'], false]
  return { ...stationCirclePaint(theme, size), 'circle-opacity': ['case', offLine, 0, 1], 'circle-stroke-color': ['get', 'color'] }
}
export const STATION_LABEL_MINZOOM = 10
/** 역명 symbol(기존 역·가상 정차역 공통). */
export function stationLabelLayout(): NonNullable<SymbolLayer['layout']> {
  return { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 15, 13], 'text-offset': [0, 0.9], 'text-anchor': 'top', 'text-max-width': 8 }
}
export function stationLabelPaint(theme: Theme): NonNullable<SymbolLayer['paint']> {
  const paint = THEME_PAINT[theme]
  return { 'text-color': paint.stationText, 'text-halo-color': paint.stationFill, 'text-halo-width': 2 }
}
/**
 * 가상 노선 편집점. 정차역(테마색 원 + 역명)과 구별되도록 노선색을 쓴다.
 * 앵커는 흰 속 + 노선색 굵은 테두리, 곡선 중점은 노선색 속 + 흰 테두리의 더 큰 원이다.
 */
const HANDLE_WHITE = '#ffffff'
export function editHandlePaint(kind: 'vertex' | 'control'): NonNullable<CircleLayer['paint']> {
  return kind === 'vertex'
    ? { 'circle-radius': 5.5, 'circle-color': HANDLE_WHITE, 'circle-stroke-width': 3, 'circle-stroke-color': ['get', 'color'] }
    : { 'circle-radius': 7, 'circle-color': ['get', 'color'], 'circle-stroke-width': 2, 'circle-stroke-color': HANDLE_WHITE }
}

/** 작은 가상 정차역 원을 잡기 쉽게 하는 투명 판정 원(보이지 않음). */
export const VIRTUAL_STATION_HIT_PAINT: NonNullable<CircleLayer['paint']> = { 'circle-radius': 10, 'circle-color': '#000000', 'circle-opacity': 0, 'circle-stroke-width': 0 }

type Paint = Record<string, unknown>
const DARK_PAINT: [RegExp, Paint][] = [
  [/^background$/, { 'background-color': MAP_BACKGROUND.dark }],
  [/^water$|^waterway$/, { 'fill-color': '#0b1624', 'line-color': '#0b1624' }],
  [/^landuse_residential$/, { 'fill-color': '#151922', 'fill-opacity': 0.6 }],
  [/^landcover_wood$|^landuse_park$/, { 'fill-color': '#141c1f' }],
  [/^building$/, { 'fill-color': '#171b24', 'fill-outline-color': '#1e2330' }],
  [/^aeroway/, { 'line-color': '#1a1f29', 'fill-color': '#161a22' }],
  [/^highway_path$/, { 'line-color': '#1d222c' }],
  [/^highway_minor$|^road_pier$/, { 'line-color': '#1b202a' }],
  [/^highway_major_casing$|^highway_motorway_casing$/, { 'line-color': '#262c39' }],
  [/^highway_major_inner$|^highway_motorway_inner$/, { 'line-color': '#1f2430' }],
  [/_subtle$/, { 'line-color': '#1f2430' }],
  [/^railway/, { 'line-color': '#1e232d' }],
  [/^boundary/, { 'line-color': '#2c3342' }],
  [/_name|^place_/, { 'text-color': '#5f6878', 'text-halo-color': '#0e1117' }],
]

const LABEL_FIELD: ExpressionSpecification = ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']]
const ROAD_SHIELD_IDS = new Set(['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us'])
const OFM_SPRITE = 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm'
const PLACE_MARKER_IDS = new Set(['place_town', 'place_city', 'place_city_large'])

/** OpenFreeMap's shield filter assumes ref_length exists. A nonnumber must not select a shield. */
function safeShieldFilter(value: unknown): unknown {
  if (!Array.isArray(value)) return value
  const operand = value[1]
  if (value[0] === '<=' && value[2] === 6 && Array.isArray(operand) && operand.length === 2 && operand[0] === 'get' && operand[1] === 'ref_length') {
    return ['<=', ['number', operand, 7], 6]
  }
  return value.map(safeShieldFilter)
}

/**
 * 받은 배경 스타일을 테마에 맞게 고친다(원본은 바꾸지 않음).
 * - 지명은 한국어(name:ko) 우선(도로 번호 방패처럼 ref 를 쓰는 라벨은 그대로)
 * - 배경 지도의 철도 선은 흐리게(우리 노선 레이어와 겹치지 않게)
 * - 다크: 무채색 dark 스타일을 저채도 남회색으로 다시 칠함
 */
export function transformMapStyle(style: StyleSpecification, theme: Theme): StyleSpecification {
  const layers = style.layers.map(layer => {
    const next = { ...layer } as typeof layer & { paint?: Paint; layout?: Paint }
    const paint: Paint = { ...(next.paint ?? {}) }
    // The shared ofm_f384 sprite has no wood-pattern. Keep the forest's color, opacity and geometry.
    if (next.type === 'fill' && next.id === 'landcover_wood' && paint['fill-pattern'] === 'wood-pattern') delete paint['fill-pattern']
    if ('filter' in next && ROAD_SHIELD_IDS.has(next.id)) next.filter = safeShieldFilter(next.filter) as typeof next.filter
    if (style.sprite === OFM_SPRITE && next.type === 'symbol' && PLACE_MARKER_IDS.has(next.id)) {
      const image = next.layout?.['icon-image']
      // This sprite names the low-zoom place marker circle_11; retain every zoom stop and other icon.
      if (Array.isArray(image) && image[0] === 'step' && Array.isArray(image[1]) && image[1].length === 1 && image[1][0] === 'zoom' && image[2] === 'circle-11') {
        const adjusted = [...image] as ExpressionSpecification; adjusted[2] = 'circle_11'
        next.layout = { ...next.layout, 'icon-image': adjusted }
      }
    }
    if (next.type === 'symbol' && /name/.test(JSON.stringify(next.layout?.['text-field'] ?? ''))) next.layout = { ...next.layout, 'text-field': LABEL_FIELD }
    if (theme === 'dark') {
      for (const [pattern, overrides] of DARK_PAINT) if (pattern.test(next.id)) {
        for (const [key, value] of Object.entries(overrides)) if (key.startsWith(`${next.type}-`) || (next.type === 'symbol' && key.startsWith('text-'))) paint[key] = value
      }
    } else if (/^railway/.test(next.id) && next.type === 'line') paint['line-opacity'] = 0.35
    if (next.type !== 'symbol' || Object.keys(paint).length) next.paint = paint
    return next
  })
  return { ...style, layers } as StyleSpecification
}

export async function fetchMapStyle(theme: Theme, fetcher: typeof fetch = fetch): Promise<StyleSpecification> {
  const response = await fetcher(MAP_STYLE_URL[theme])
  if (!response.ok) throw Error(`지도 스타일 HTTP ${response.status}`)
  return transformMapStyle(await response.json() as StyleSpecification, theme)
}

/**
 * 편집기 지도 출처(#101). MapLibre 기본 출처 컨트롤은 배경 타일 정보(TileJSON)의 출처와 직접 지정한 출처를 이어 붙여
 * OpenStreetMap이 두 번 나오고 두 줄로 접힌다. 필요한 출처(OpenFreeMap·OpenMapTiles·OpenStreetMap/ODbL)를 링크와 함께 한 줄에 한 번씩 담는다.
 */
export const EDITOR_MAP_ATTRIBUTION = '<a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a> (<a href="https://opendatacommons.org/licenses/odbl/" target="_blank" rel="noopener noreferrer">ODbL</a>)'
