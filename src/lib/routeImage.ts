import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import type { Theme } from './theme'
import { textBoxPosition } from './textLayout'

/**
 * 노선 이미지 내보내기(#65): 공유용 카드 PNG 의 크기·배치·글자를 계산하고 2D 캔버스에 그린다.
 * 지도 그림(mapImage)은 따로 캡처해 받으며, 이 파일은 브라우저 지도 엔진에 의존하지 않아 단위 테스트할 수 있다.
 */

export type PresetId = 'x' | 'instagram' | 'square' | 'hires'
export type Preset = { id: PresetId; label: string; note: string; width?: number; height?: number }
/** SNS 권장 규격: X(트위터) 16:9 1200×675, 인스타그램 세로 4:5 1080×1350, 정사각 1080×1080, 현재 지도 비율 2배. */
export const PRESETS: readonly Preset[] = [
  { id: 'x', label: 'X(트위터)', note: '16:9', width: 1200, height: 675 },
  { id: 'instagram', label: '인스타그램 세로', note: '4:5', width: 1080, height: 1350 },
  { id: 'square', label: '정사각', note: '1:1', width: 1080, height: 1080 },
  { id: 'hires', label: '고해상도', note: '현재 비율 2배' },
]
/** 고해상도 프리셋의 긴 변 상한(브라우저 캔버스·WebGL 한도 안쪽). */
export const MAX_IMAGE_SIDE = 4096
const MIN_IMAGE_SIDE = 480

export type Size = { width: number; height: number }

/** 프리셋 크기. 고해상도는 현재 지도 화면 비율을 2배로 키우되 긴 변을 MAX_IMAGE_SIDE 로, 짧은 변을 480 이상으로 맞춘다. */
export function presetSize(id: PresetId, viewport: Size): Size {
  const preset = PRESETS.find(item => item.id === id)
  if (!preset) throw Error(`알 수 없는 이미지 크기: ${id}`)
  if (preset.width && preset.height) return { width: preset.width, height: preset.height }
  // 비율은 지도 화면을 따르되 너무 길쭉하면(모바일 세로 등) 1:2 안으로 묶는다.
  const ratio = Math.min(2, Math.max(0.5, Math.max(1, viewport.width) / Math.max(1, viewport.height)))
  let width = Math.max(MIN_IMAGE_SIDE, viewport.width * 2)
  let height = width / ratio
  if (height < MIN_IMAGE_SIDE) { height = MIN_IMAGE_SIDE; width = height * ratio }
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

/** 프리셋 보조 설명. 고해상도는 실제 결과 크기 기준(긴 변 상한에 걸려 2배보다 작아지면 그렇다고 적는다). */
export function presetNote(id: PresetId, viewport: Size): string {
  const preset = PRESETS.find(item => item.id === id)
  if (!preset) throw Error(`알 수 없는 이미지 크기: ${id}`)
  if (id !== 'hires') return preset.note
  const size = presetSize(id, viewport)
  return size.width < Math.round(Math.max(480, viewport.width * 2)) ? `현재 비율, 긴 변 최대 ${MAX_IMAGE_SIDE}px` : preset.note
}

export type Rect = { x: number; y: number; width: number; height: number }
export type CardLayout = {
  width: number; height: number; unit: number; pad: number; radius: number
  top: Rect; map: Rect; bottom: Rect
  titleSize: number; metaSize: number; footerSize: number; attributionSize: number; labelSize: number
  gap: number; sectionGap: number; textX: number; legendRowHeight: number
  title: Rect; routeLegend: Rect; footer: Rect; attribution: Rect
  /** 지도 캡처 해상도(CSS px 당 화면 px). 선 굵기·역명 크기가 카드 크기에 비례해 읽히게 한다. */
  pixelRatio: number
}

/** 카드 배치: 위 띠(노선명·색·범례) / 지도 / 아래 띠(사이트·지도 출처). 모든 값은 정수 px. */
export function cardLayout(width: number, height: number, legendRows = 0, _legacyHasSubtitle?: boolean): CardLayout {
  const unit = Math.sqrt(width * height) / 1000
  const r = (value: number) => Math.round(value * unit)
  const pad = r(40)
  const titleSize = r(46)
  const metaSize = r(22)
  const footerSize = r(19)
  const attributionSize = Math.max(11, r(15))
  const gap = Math.max(4, r(8)), sectionGap = gap * 2
  const textX = pad + Math.max(6, r(12)) + sectionGap
  const title = { x: textX, y: pad, width: width - textX - pad, height: Math.ceil(titleSize * 1.25) }
  const headerEnd = title.y + title.height
  const legendRowHeight = Math.ceil(Math.max(12, Math.round(metaSize * .85)) * 1.25)
  const routeLegend = { x: pad, y: headerEnd + (legendRows ? gap : 0), width: width - pad * 2, height: legendRows * legendRowHeight }
  const topHeight = routeLegend.y + routeLegend.height + sectionGap
  const bottomHeight = sectionGap + Math.ceil(footerSize * 1.25) + gap + Math.ceil(attributionSize * 1.25) + pad
  const map = { x: pad, y: topHeight, width: width - pad * 2, height: Math.max(1, height - topHeight - bottomHeight) }
  const footer = { x: pad, y: map.y + map.height + sectionGap, width: width - pad * 2, height: Math.ceil(footerSize * 1.25) }
  const attribution = { x: pad, y: footer.y + footer.height + gap, width: footer.width, height: Math.ceil(attributionSize * 1.25) }
  return {
    width, height, unit, pad, radius: r(22),
    top: { x: 0, y: 0, width, height: topHeight },
    map,
    bottom: { x: 0, y: map.y + map.height, width, height: height - map.y - map.height },
    titleSize, metaSize, footerSize, attributionSize, labelSize: Math.max(12, r(19)),
    gap, sectionGap, textX, legendRowHeight, title, routeLegend, footer, attribution,
    pixelRatio: Math.min(4, Math.max(1, Math.round(unit * 2 * 100) / 100)),
  }
}

const EARTH_RADIUS_KM = 6371.0088
/** 선형 길이(km, 대권 거리 합). */
export function routeLengthKm(coordinates: Coordinate[]): number {
  let total = 0
  for (let i = 1; i < coordinates.length; i++) {
    const [lon1, lat1] = coordinates[i - 1].map(value => value * Math.PI / 180)
    const [lon2, lat2] = coordinates[i].map(value => value * Math.PI / 180)
    const a = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lon2 - lon1) / 2) ** 2
    total += 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
  }
  return total
}

/** '약 12.3km' 형식(10km 미만은 소수 둘째 자리까지 버리지 않고 한 자리로 반올림). */
export const formatKm = (km: number) => `약 ${km < 100 ? km.toLocaleString('ko-KR', { maximumFractionDigits: 1, minimumFractionDigits: 1 }) : Math.round(km).toLocaleString('ko-KR')}km`

/** 파일 이름: railsketch-<노선명>-<가로>x<세로>와 허용한 이미지 확장자. 이름은 40자로 제한한다. */
export function routeImageFilename(routeName: string, size: Size, format: ExportFormat = 'png'): string {
  if (format !== 'png' && format !== 'svg') throw Error('지원하지 않는 이미지 파일 형식입니다.')
  const cleaned = routeName.normalize('NFC').replace(/[\\/:*?"<>|#%&{}$!'`@+=~^,;[\]()\u0000-\u001f\u007f]/g, '-').replace(/\s+/g, '-').replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '')
  // 코드 포인트 단위로 잘라 이모지 같은 서로게이트 쌍이 쪼개지지 않게 한다.
  const slug = [...cleaned].slice(0, 40).join('').replace(/[-.]+$/, '')
  return `railsketch-${slug || 'route'}-${size.width}x${size.height}.${format}`
}

/** 이미지로 만들 수 있는지: 선형 점이 2개 이상이어야 한다. 안 되면 사용자에게 보일 이유를 돌려준다. */
export type ExportMode = 'map' | 'schematic'
/** highlight: 전체망 배치 위에 선택 노선만 노선색으로 강조한 노선도(#93). 노선도에서만 쓴다. */
export type ExportScope = 'route' | 'network' | 'highlight'
export type ExportFormat = 'png' | 'svg'

/** App이 선택 노선을 첫 항목에 두며, 전체 범위는 저장된 모든 비어 있지 않은 노선을 읽는다. */
export function exportScopeRoutes(scenario: Pick<Scenario, 'routes'>, scope: ExportScope = 'route'): ScenarioRoute[] {
  return scope !== 'route' ? scenario.routes.filter(route => route.geometry.coordinates.length || route.stations.length) : scenario.routes.slice(0, 1)
}

/** 전체 노선도에는 선 위 정차역이 2개 이상인 노선을 담는다. */
export function exportScopeBlockReason(scenario: Pick<Scenario, 'routes'>, scope: ExportScope = 'route', mode: ExportMode = 'map'): string | null {
  const routes = exportScopeRoutes(scenario, scope)
  if (scope === 'route') return exportBlockReason(routes[0]?.geometry.coordinates ?? [], mode, routes[0]?.stations)
  if (scope === 'highlight') {
    if (mode !== 'schematic') return '노선 강조는 노선도에서만 만들 수 있습니다.'
    const active = scenario.routes[0]
    if (!active || exportBlockReason(active.geometry.coordinates, mode, active.stations)) return '강조할 선택 노선에 선 위 정차역이 2개 이상 있어야 합니다.'
    return routes.filter(route => !exportBlockReason(route.geometry.coordinates, mode, route.stations)).length >= 2 ? null : '노선 강조에는 선 위 정차역이 2개 이상인 노선이 둘 이상 필요합니다.'
  }
  if (mode === 'schematic') return routes.some(route => !exportBlockReason(route.geometry.coordinates, mode, route.stations)) ? null : '전체 노선도에는 선 위 정차역이 2개 이상인 노선이 필요합니다.'
  return routes.some(route => !exportBlockReason(route.geometry.coordinates)) ? null : '전체 가상망에 그려진 노선이 있어야 이미지를 만들 수 있습니다.'
}

export function exportScopeBounds(scenario: Pick<Scenario, 'routes'>, scope: ExportScope = 'route'): [number, number, number, number] | null {
  const routes = exportScopeRoutes(scenario, scope)
  return routeBounds(routes.flatMap(route => route.geometry.coordinates), routes.flatMap(route => route.stations.map(station => station.coordinate)))
}
export function exportBlockReason(coordinates: Coordinate[], mode: ExportMode = 'map', stations: { along?: unknown }[] = []): string | null {
  if (mode === 'schematic') return stations.filter(station => station.along).length < 2 ? '노선도는 선에 붙은 정차역이 2개 이상 있어야 만들 수 있습니다.' : null
  if (coordinates.length < 2) return '노선을 먼저 그려 주세요. 선형 점이 2개 이상 있어야 이미지를 만들 수 있습니다.'
  const [first] = coordinates
  if (coordinates.every(point => point[0] === first[0] && point[1] === first[1])) return '선형 점이 모두 같은 위치라 지도 범위를 정할 수 없습니다.'
  return null
}

/** 카드에 맞출 지도 범위: 선형과 정차역을 모두 담는 경계 [서, 남, 동, 북]. */
export function routeBounds(coordinates: Coordinate[], stations: Coordinate[] = []): [number, number, number, number] | null {
  const points = [...coordinates, ...stations]
  if (!points.length) return null
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [lon, lat] of points) { box[0] = Math.min(box[0], lon); box[1] = Math.min(box[1], lat); box[2] = Math.max(box[2], lon); box[3] = Math.max(box[3], lat) }
  return box
}

export const SITE_NAME = '레일스케치'
export const SITE_URL = 'railsketch.pages.dev'
/** 지도 출처(ODbL·OpenFreeMap 조건). 카드에는 언제나 그린다. */
export const MAP_ATTRIBUTION = '© OpenStreetMap contributors, OpenFreeMap © OpenMapTiles'

export const CARD_FONTS = {
  display: "'Seoul Namsan', 'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
  body: "'Pretendard Variable', Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
} as const

export const CARD_THEME = {
  dark: { background: '#12151c', text: '#eef1f6', muted: '#9aa3b2', faint: '#697285', frame: 'rgba(255, 255, 255, 0.10)', mapFallback: '#181c25' },
  light: { background: '#eef0f3', text: '#111827', muted: '#566072', faint: '#8a93a3', frame: 'rgba(15, 23, 42, 0.12)', mapFallback: '#ffffff' },
} as const

export type CardInfo = { routeName: string; color: string; stationCount: number; lengthKm: number; scenarioName?: string | null; routeCount?: number; excludedStationCount?: number; excludedRouteCount?: number }

/** 2D 캔버스에서 쓰는 메서드만 모은 형(테스트에서는 기록용 가짜를 넣는다). */
export type CardContext = Pick<CanvasRenderingContext2D, 'fillRect' | 'fillText' | 'strokeText' | 'measureText' | 'save' | 'restore' | 'beginPath' | 'clip' | 'drawImage' | 'stroke' | 'fill' | 'roundRect'> & {
  fillStyle: CanvasRenderingContext2D['fillStyle']; strokeStyle: CanvasRenderingContext2D['strokeStyle']; font: string
  textBaseline: CanvasTextBaseline; textAlign: CanvasTextAlign; lineWidth: number; lineJoin: CanvasLineJoin
}

/** 주어진 폭에 맞게 끝을 '…'로 줄인다(아주 긴 노선명). */
export function fitText(ctx: Pick<CardContext, 'measureText'>, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const chars = [...text]
  let low = 0, high = chars.length
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (ctx.measureText(`${chars.slice(0, mid).join('')}…`).width <= maxWidth) low = mid
    else high = mid - 1
  }
  return `${chars.slice(0, low).join('').trimEnd()}…`
}

/** linked: 환승·기존 역 연결 역. 노선도와 같이 역명을 굵게(700, 일반 500) 쓴다(#93). */
export type StationLabel = { name: string; x: number; y: number; linked?: boolean }
export type PlacedLabel = { name: string; text: string; box: Rect; baseline: number; linked?: boolean }
/** 역명 자리 후보 순서: 아래, 위, 오른쪽, 왼쪽. */
const LABEL_SIDES = ['below', 'above', 'right', 'left'] as const
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const within = (box: Rect, area: Rect) => box.x >= area.x && box.y >= area.y && box.x + box.width <= area.x + area.width && box.y + box.height <= area.y + area.height

/**
 * 역명 자리 정하기(카드 좌표). 역마다 아래, 위, 오른쪽, 왼쪽 순으로 두어 보고, 지도 칸을 벗어나거나
 * 이미 놓인 역명이나 역 원과 겹치면 다음 자리로 넘긴다. 넷 다 안 되면 그 역명은 생략한다(지도 위 역 원은 남는다).
 */
export function placeStationLabels(stations: StationLabel[], measure: (text: string) => number, fontSize: number, area: Rect, dotRadius: number, maxWidth = area.width * 0.4): PlacedLabel[] {
  const height = Math.round(fontSize * 1.3)
  const gap = dotRadius + Math.round(fontSize * 0.25)
  const inset = Math.round(fontSize * 0.3)
  const usable = { x: area.x + inset, y: area.y + inset, width: area.width - inset * 2, height: area.height - inset * 2 }
  const taken: Rect[] = stations.map(station => ({ x: station.x - dotRadius, y: station.y - dotRadius, width: dotRadius * 2, height: dotRadius * 2 }))
  const placed: PlacedLabel[] = []
  for (const station of stations) {
    const text = station.name.trim()
    if (!text) continue
    const width = Math.min(Math.ceil(measure(text)), Math.floor(maxWidth))
    const boxes: Record<typeof LABEL_SIDES[number], Rect> = {
      below: { x: station.x - width / 2, y: station.y + gap, width, height },
      above: { x: station.x - width / 2, y: station.y - gap - height, width, height },
      right: { x: station.x + gap, y: station.y - height / 2, width, height },
      left: { x: station.x - gap - width, y: station.y - height / 2, width, height },
    }
    const box = LABEL_SIDES.map(side => boxes[side]).find(candidate => within(candidate, usable) && !taken.some(other => overlaps(candidate, other)))
    if (!box) continue
    taken.push(box)
    placed.push({ name: station.name, text, box, baseline: box.y + Math.round(fontSize * 1.0), linked: station.linked })
  }
  return placed
}

/** labels: 카드 좌표의 역 위치와 이름. dotRadius: 지도 위 역 원의 바깥 반지름(카드 px). */
export type CardLegend = { id: string; name: string; color: string }
export type PlacedLegend = CardLegend & { x: number; row: number; width: number }

/** 모든 노선명을 남겨 줄바꿈하는 색상 범례. 이름이 한 줄에도 안 맞으면 설명과 함께 중단한다. */
export function cardLegendLayout(items: CardLegend[], width: number, fontSize: number, measure: (text: string) => number, spacing?: { markerSpace: number; itemGap: number }): { items: PlacedLegend[]; rows: number } {
  const markerSpace = spacing?.markerSpace ?? fontSize * 1.8, itemGap = spacing?.itemGap ?? fontSize * 1.5
  let x = 0, row = 0
  const placed = items.map(item => {
    const itemWidth = Math.ceil(measure(item.name)) + markerSpace
    if (itemWidth > width) throw Error('노선 이름이 범례에 맞지 않습니다. 이름을 줄이거나 더 큰 이미지 크기를 선택해 주세요.')
    if (x && x + itemWidth > width) { row++; x = 0 }
    const result = { ...item, x, row, width: itemWidth }
    x += itemWidth + itemGap
    return result
  })
  return { items: placed, rows: placed.length ? row + 1 : 0 }
}

/** labelColor: 지도 카드 역명 색. 주면 노선도 문법(회색 한 색, 굵기로 환승 구분)을 쓴다(#93). */
export type CardExtras = { labels?: StationLabel[]; dotRadius?: number; attribution?: string; legend?: PlacedLegend[]; labelColor?: string }

/** 카드 전체를 그린다. 지도 그림은 이미 정확한 크기로 캡처된 것(캔버스·이미지)을 지도 칸에 맞춰 넣는다. */
export function drawRouteCard(ctx: CardContext, layout: CardLayout, info: CardInfo, theme: Theme, mapImage: CanvasImageSource | null, extras: CardExtras = {}) {
  const colors = CARD_THEME[theme]
  const { pad, unit, map } = layout
  ctx.fillStyle = colors.background
  ctx.fillRect(0, 0, layout.width, layout.height)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'

  // 위 띠: 노선색 막대 + 노선명(남산체)
  const chipWidth = Math.max(6, Math.round(12 * unit))
  ctx.fillStyle = info.color
  ctx.beginPath()
  ctx.roundRect(pad, layout.title.y + (layout.title.height - layout.titleSize) / 2, chipWidth, layout.titleSize, chipWidth / 2)
  ctx.fill()
  const textWidth = layout.title.width
  ctx.fillStyle = colors.text
  ctx.font = `800 ${layout.titleSize}px ${CARD_FONTS.display}`
  const title = fitText(ctx, info.routeName.trim() || '이름 없는 노선', textWidth)
  const titlePosition = textBoxPosition(ctx, title, layout.title, layout.titleSize)
  ctx.fillText(title, titlePosition.x, titlePosition.y)
  if (extras.legend?.length) {
    const legendSize = Math.max(12, Math.round(layout.metaSize * .85))
    ctx.font = `700 ${legendSize}px ${CARD_FONTS.body}`
    for (const item of extras.legend) {
      const x = pad + item.x, row = { x: layout.textX + item.x, y: layout.routeLegend.y + item.row * layout.legendRowHeight, width: item.width - (layout.textX - pad), height: layout.legendRowHeight }
      ctx.fillStyle = item.color
      const markHeight = Math.max(3, legendSize * .24)
      ctx.fillRect(x, row.y + (row.height - markHeight) / 2, layout.textX - pad - layout.gap, markHeight)
      ctx.fillStyle = colors.text
      const position = textBoxPosition(ctx, item.name, row, legendSize)
      ctx.fillText(item.name, position.x, position.y)
    }
  }

  // 지도 칸: 둥근 모서리로 자르고 얇은 테두리
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(map.x, map.y, map.width, map.height, layout.radius)
  ctx.clip()
  ctx.fillStyle = colors.mapFallback
  ctx.fillRect(map.x, map.y, map.width, map.height)
  if (mapImage) ctx.drawImage(mapImage, map.x, map.y, map.width, map.height)
  ctx.restore()
  ctx.strokeStyle = colors.frame
  ctx.lineWidth = Math.max(1, Math.round(1.5 * unit))
  ctx.beginPath()
  ctx.roundRect(map.x, map.y, map.width, map.height, layout.radius)
  ctx.stroke()

  // 역명: 카드 글꼴(Pretendard)로 직접 그리고 테마 배경색 테두리(halo)로 지도 위에서도 읽히게 한다.
  if (extras.labels?.length) {
    ctx.font = `700 ${layout.labelSize}px ${CARD_FONTS.body}`
    const placed = placeStationLabels(extras.labels, text => ctx.measureText(text).width, layout.labelSize, map, extras.dotRadius ?? Math.round(8 * unit))
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(3, Math.round(layout.labelSize * 0.3))
    ctx.strokeStyle = colors.background
    ctx.fillStyle = extras.labelColor ?? colors.text
    for (const label of placed) {
      // 자리는 굵은 글꼴(700) 너비로 잡고, 노선도 문법이면 일반역만 500으로 쓴다.
      if (extras.labelColor) ctx.font = `${label.linked ? 700 : 500} ${layout.labelSize}px ${CARD_FONTS.body}`
      const text = fitText(ctx, label.text, label.box.width + 1)
      ctx.strokeText(text, label.box.x, label.baseline)
      ctx.fillText(text, label.box.x, label.baseline)
    }
  }

  // 아래 띠: 사이트 이름과 주소, 필수 저작자 표시.
  const footerWidth = layout.footer.width
  ctx.font = `700 ${layout.footerSize}px ${CARD_FONTS.body}`
  ctx.fillStyle = colors.text
  const siteName = fitText(ctx, SITE_NAME, footerWidth)
  const footerPosition = textBoxPosition(ctx, `${siteName} ${SITE_URL}`, layout.footer, layout.footerSize)
  ctx.fillText(siteName, textBoxPosition(ctx, siteName, layout.footer, layout.footerSize).x, footerPosition.y)
  const urlX = pad + ctx.measureText(siteName).width + layout.gap
  ctx.font = `600 ${layout.footerSize}px ${CARD_FONTS.body}`
  ctx.fillStyle = colors.muted
  const url = fitText(ctx, SITE_URL, Math.max(0, pad + footerWidth - urlX))
  ctx.fillText(url, textBoxPosition(ctx, url, { ...layout.footer, x: urlX }, layout.footerSize).x, footerPosition.y)
  ctx.font = `500 ${layout.attributionSize}px ${CARD_FONTS.body}`
  ctx.fillStyle = colors.faint
  // 출처는 줄이지 않는다: 폭이 모자라면 글자를 작게 해서라도 전부 넣는다.
  const attribution = extras.attribution ?? MAP_ATTRIBUTION
  const attributionWidth = ctx.measureText(attribution).width
  const attributionSize = attributionWidth > layout.attribution.width ? Math.max(8, Math.floor(layout.attributionSize * layout.attribution.width / attributionWidth)) : layout.attributionSize
  ctx.font = `500 ${attributionSize}px ${CARD_FONTS.body}`
  const attributionPosition = textBoxPosition(ctx, attribution, layout.attribution, attributionSize)
  ctx.fillText(attribution, attributionPosition.x, attributionPosition.y)
}
