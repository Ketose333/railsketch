import { isOfficialColor, LINE_COLORS, NEUTRAL_LINE_COLOR, VIRTUAL_LINE_COLOR } from '../config'
import type { ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import type { Rect } from './routeImage'
import { schematicLineDisplayName, type NamedLine } from './lineDisplayName'
import { stationComplexLineIds } from './stationComplexes'
import { schematicSpacing } from './schematicSpacing'

/**
 * 노선도 공통 문법. 단일·전체망 노선도가 같은 규칙으로 정차역 순서, 환승 표식 자료, 계통 약칭,
 * 역명 줄 나눔, 종점 배지 글자, 45° 환승 막대·노선명 묶음, 비율을 정한다. 배치(열·격자)는 각 노선도가 맡는다.
 */

/** filled: 공식색 또는 같은 계통 준용색이 있어 배지를 그 색으로 채운다. official 은 출처 문서가 그 노선을 직접 지정한 색인지만 뜻한다. */
export type TransferBadge = { lineId: string; text: string; color: string; dashed: boolean; official: boolean; filled: boolean }
export type PlacedBadge = TransferBadge & { box: Rect; lines: string[]; lineHeight: number; shape: 'circle' | 'pill' }
export type Point = { x: number; y: number }
/** 환승역을 지나는 45° 노선색 막대. from 은 왼쪽 아래 끝, to 는 오른쪽 위 끝이다. */
export type TransferMark = TransferBadge & { from: Point; to: Point }
export type SchematicText = { text: string; color: string; size: number; box: Rect }
export type DiagramMeasure = (text: string, size: number, weight?: 500 | 700) => number
/** 환승 막대 옆 노선명 한 줄. 연속한 번호 노선은 한 줄에 나란히 둔다. */
export type TransferMarkRow = { size: number; items: { text: string; color: string; width: number }[] }

/** 참고 노선도처럼 급행 계통마다 다른 색을 쓴다(빨강·주황·초록·보라). */
export const EXPRESS_COLORS = ['#ff0000', '#ff7a00', '#00843d', '#8b3fb5'] as const
export const EXPRESS_COLOR = EXPRESS_COLORS[0]
export const EXPRESS_LOCAL_TEXT = '이후 각역정차'
const DIAGONAL = Math.SQRT1_2

/** 기호와 축척 안내는 노선·역명 영역 아래 한 줄에 따로 둔다. */
export function schematicAreas(area: Rect, fontSize: number): { content: Rect; legend: Rect } {
  const { gap, inset, legendHeight } = schematicSpacing(fontSize)
  return { content: { x: area.x + inset, y: area.y + inset, width: Math.max(1, area.width - inset * 2), height: Math.max(1, area.height - inset * 2 - gap - legendHeight) }, legend: { x: area.x + inset, y: area.y + area.height - inset - legendHeight, width: Math.max(1, area.width - inset * 2), height: legendHeight } }
}

/** 저장 순서는 보존하고 선 위 정차역만 along 순서로 읽는다. */
export function schematicStations(route: Pick<ScenarioRoute, 'stations'>): ScenarioStation[] {
  return route.stations.filter(station => station.along).slice().sort((a, b) => a.along!.segment - b.along!.segment || a.along!.t - b.along!.t)
}

/** 가까운 역이나 색(공식·준용)을 환승 근거로 만들지 않는다. 알 수 없는 노선 ID도 중립으로 표시한다. */
export function transferBadges(station: ScenarioStation, baseline: Pick<Baseline, 'stations' | 'lines'>, exportedServices?: readonly NamedLine[]): TransferBadge[] {
  const connected = station.connectsToStationId ? baseline.stations.find(item => item.id === station.connectsToStationId) : undefined
  if (station.connectsToStationId && !connected) throw Error('연결역 자료를 찾을 수 없어 노선도를 만들지 않았습니다. 기준망 자료를 다시 읽거나 기존 역 연결을 확인해 주세요.')
  if (!connected) return []
  const lineIds = stationComplexLineIds(connected, baseline.stations)
  const context = exportedServices ?? baseline.lines.filter(line => lineIds.includes(line.id))
  return lineIds.map(lineId => {
    const line = baseline.lines.find(item => item.id === lineId)
    const official = isOfficialColor(lineId)
    const configured = line && Object.prototype.hasOwnProperty.call(LINE_COLORS, lineId) ? LINE_COLORS[lineId] : undefined
    const dashed = line?.status !== 'operating'
    const displayName = line ? schematicLineDisplayName(line, context) : '노선 정보 없음'
    const text = displayName.replace(/^([0-9]+)호선$/, '$1')
    return { lineId, text, color: configured?.color ?? (dashed ? NEUTRAL_LINE_COLOR.planned : NEUTRAL_LINE_COLOR.operating), dashed, official, filled: !!configured && !dashed }
  })
}

/**
 * 같은 시나리오의 다른 가상 노선 중 이 역과 명시적 환승 묶음(interchangeId)을 공유하는 노선. 노선마다 하나, 입력 순서대로 둔다.
 * 가까운 좌표나 같은 역명으로 환승을 추론하지 않는다. 가상 노선은 사용자가 정한 노선색 실선으로 표시한다.
 */
export function virtualTransferBadges(station: ScenarioStation, routeId: string, routes: readonly ScenarioRoute[]): TransferBadge[] {
  if (!station.interchangeId) return []
  // 상대 노선의 선 위 정차역(along)만 본다. 선 밖 역은 그 노선의 노선도에도 없으므로 환승으로 표시하지 않는다.
  return routes.filter(peer => peer.id !== routeId && schematicStations(peer).some(item => item.interchangeId === station.interchangeId)).map(peer => ({
    lineId: `scenario:${peer.id}`, text: (peer.name.trim() || '이름 없는 노선').replace(/^([0-9]+)호선$/, '$1'),
    color: peer.color ?? VIRTUAL_LINE_COLOR, dashed: false, official: false, filled: true,
  }))
}

/** 이 정차역들이 연결한 기존 역 복합체의 모든 노선. 같은 번호 노선의 지역 구분(예: 수도권 1호선)을 이 범위 안에서만 한다. */
export function exportedServiceLines(stations: readonly ScenarioStation[], baseline: Pick<Baseline, 'stations' | 'lines'>): NamedLine[] {
  const lineIds = new Set(stations.flatMap(station => {
    const connected = baseline.stations.find(item => item.id === station.connectsToStationId)
    return connected ? stationComplexLineIds(connected, baseline.stations) : []
  }))
  return baseline.lines.filter(line => lineIds.has(line.id))
}

/** 원문을 코드 포인트 경계에서 감싼다. 줄들을 연결하면 원문과 같고 생략이나 임의 약칭이 없다. */
export function wrapBadgeText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  let line = ''
  for (const char of text) {
    if (measure(char) > maxWidth) throw Error('환승 노선명이 이 이미지 크기에 맞지 않습니다. 다른 이미지 크기를 선택해 주세요.')
    if (line && measure(line + char) > maxWidth) { lines.push(line); line = '' }
    line += char
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

/**
 * 노선도 환승 표기용 계통 약칭. 실제 노선도처럼 같은 계통의 지선·구간은 한 이름으로 묶는다
 * (예: 경의선 서울역 지선 → 경의중앙). 원장 이름·저장 자료·환승 관계는 바꾸지 않는다.
 */
const DIAGRAM_LINE_NAMES: Record<string, string> = {
  'korail-suin-bundang': '수인분당', 'shinbundang': '신분당',
  'korail-gyeongui-jungang-main': '경의중앙', 'korail-gyeongui-seoul-branch': '경의중앙',
  'korail-gyeongchun': '경춘', 'korail-gyeonggang': '경강', 'korail-seohae': '서해',
  'arex-airport-railroad': '공항', 'incheon-airport-maglev': '자기부상',
  'incheon-metro-1': '인천1', 'incheon-metro-2': '인천2',
  'ui-sinseol': '우이신설', 'sillim': '신림', 'uijeongbu-lrt': '의정부', 'yongin-everline': '용인', 'gimpo-goldline': '김포골드',
  'gtx-a-north': 'GTX-A', 'gtx-a-suseo-dongtan': 'GTX-A', 'korail-ktx-gyeongbu-seoul': 'KTX',
  'korail-daegyeong': '대경', 'busan-gimhae-lrt': '부산김해', 'yangsan-line': '양산', 'korail-donghae-metro': '동해',
}
/** 등록된 계통 약칭, 없으면 단일 이름의 끝 '선'만 생략한다(지선·괄호 표기는 원문 유지). */
export function diagramLineName(badge: Pick<TransferBadge, 'lineId' | 'text'>): string {
  if (/^\d+$/.test(badge.text)) return badge.text
  return DIAGRAM_LINE_NAMES[badge.lineId] ?? (/^[^\s()]+[^지\s]선$/.test(badge.text) ? badge.text.slice(0, -1) : badge.text)
}
/** 같은 계통(약칭 등록 노선)은 한 묶음, 그 밖에는 노선 ID 하나가 한 묶음이다. */
const diagramLineFamily = (badge: Pick<TransferBadge, 'lineId'>) => DIAGRAM_LINE_NAMES[badge.lineId] ?? badge.lineId

/** 종점 원형 배지의 노선 약칭. 'N호선'은 번호, 그 밖에는 끝의 '선'만 떼고 글자를 줄로 나눈다. */
export function terminalBadgeLines(name: string): string[] {
  const trimmed = name.trim(), numbered = trimmed.match(/^(\d+)호선$/)
  const chars = [...(numbered ? numbered[1] : trimmed.replace(/선$/, '') || trimmed || '노선')]
  const count = chars.length <= 2 ? 1 : chars.length <= 6 ? 2 : 3, per = Math.ceil(chars.length / count)
  return Array.from({ length: Math.ceil(chars.length / per) }, (_, index) => chars.slice(index * per, (index + 1) * per).join(''))
}

/** 노선 자신을 가리키는 표기(종점 배지와 같은 글자). 환승 표식에서 자기 노선을 뺄 때 쓴다. */
export const routeDiagramName = (route: Pick<ScenarioRoute, 'name'>) => terminalBadgeLines(route.name).join('')

/**
 * 기존 노선을 그대로 옮긴 노선인지: 연결·환승 역이 2개 이상이고 그 모두에 같은 이름의 계통이 있다.
 * 일부 역만 이어진 같은 이름 노선은 실제 환승이므로 아니다.
 */
export function isOwnFamilyRoute(stations: readonly ScenarioStation[], ownName: string, baseline: Pick<Baseline, 'stations' | 'lines'>, exportedServices: readonly NamedLine[]): boolean {
  const linked = stations.filter(station => station.connectsToStationId || station.interchangeId)
  return linked.length >= 2 && linked.every(station => transferBadges(station, baseline, exportedServices).some(badge => diagramLineName(badge) === ownName))
}

export type StationTransferContext = { routeId: string; ownName: string; ownFamily: boolean; baseline: Pick<Baseline, 'stations' | 'lines'>; exportedServices: readonly NamedLine[]; routes: readonly ScenarioRoute[] }
/**
 * 한 정차역의 환승 표식 순서: 연결한 기존 역의 노선(같은 계통은 하나) 다음에 같은 환승 묶음의 다른 가상 노선.
 * 자기 노선(ownFamily 일 때)과 같은 약칭, 이미 둔 약칭과 겹치는 가상 노선은 뺀다. 연결 자료는 바꾸지 않는다.
 */
export function stationTransferBadges(station: ScenarioStation, context: StationTransferContext): TransferBadge[] {
  const { routeId, ownName, ownFamily, baseline, exportedServices, routes } = context
  const existing = transferBadges(station, baseline, exportedServices).filter((badge, index, all) => !(ownFamily && diagramLineName(badge) === ownName) && all.findIndex(item => diagramLineFamily(item) === diagramLineFamily(badge)) === index)
  const shown = new Set([ownName, ...existing.map(diagramLineName)])
  return [...existing, ...virtualTransferBadges(station, routeId, routes).filter(badge => { const name = diagramLineName(badge); if (shown.has(name)) return false; shown.add(name); return true })]
}

/** 노선도 양식의 비율. 역명 글자 크기 F를 기준으로 선·기호·환승 표식·급행선을 함께 키운다. */
export function schematicMetrics(fontSize: number, expressCount = 0) {
  const F = fontSize, expressOffsets = Array.from({ length: expressCount }, (_, index) => F * (.82 + index * .45))
  const corner = Math.max(F * 1.6, (expressOffsets.at(-1) ?? 0) + F * .45)
  return {
    // 나무위키 수인·분당선 SVG 실측 비율(비공개 조사 문서 railsketch-diagram-reference-2026-11-06.md 1절).
    radius: Math.max(3.5, F * .27), transferRadius: Math.max(5, F * .37), lineWidth: Math.max(4, F * .39),
    markWidth: Math.max(2.5, F * .285), markLow: F * 1.46, markHigh: F * 1.46, markSpacing: Math.max(2.5, F * .285),
    labelOffset: F * 1.06, labelHeight: Math.ceil(F * 1.4), expressOffsets, expressWidth: Math.max(1.5, F * .08), expressRadius: Math.max(3, F * .16),
    corner, turnDepth: corner + F * .5, stepMin: F * 2.4, stepMax: F * 3, columnGap: F * 1.2, terminalRadius: Math.max(10, F * .7),
    numberSize: Math.max(10, F * 1.15), nameSize: Math.max(10, F * .74), expressLabelSize: Math.max(10, F * .55),
  }
}
export type SchematicMetrics = ReturnType<typeof schematicMetrics>

/** 환승 막대의 노선명 쪽 끝(꼬리) 방향. 단일 노선도는 왼쪽 아래(sw)다. */
export type MarkTail = 'sw' | 'se' | 'nw' | 'ne'
export const MARK_TAILS: Record<MarkTail, Point> = { sw: { x: -DIAGONAL, y: DIAGONAL }, se: { x: DIAGONAL, y: DIAGONAL }, nw: { x: -DIAGONAL, y: -DIAGONAL }, ne: { x: DIAGONAL, y: -DIAGONAL } }
/** 역 중심 기준의 45° 환승 막대. from 은 꼬리(노선명 쪽) 끝이고, 여러 노선은 막대 방향과 수직으로 나란히 둔다. */
export function transferMarks(badges: readonly TransferBadge[], m: Pick<SchematicMetrics, 'markSpacing' | 'markLow' | 'markHigh'>, tail: MarkTail = 'sw'): TransferMark[] {
  const t = MARK_TAILS[tail]
  return badges.map((badge, k) => {
    const shift = (k - (badges.length - 1) / 2) * m.markSpacing
    const base = { x: shift * t.y, y: shift * -t.x }
    return { ...badge, from: { x: base.x + m.markLow * t.x, y: base.y + m.markLow * t.y }, to: { x: base.x - m.markHigh * t.x, y: base.y - m.markHigh * t.y } }
  })
}

/** 환승 막대 옆 노선명 묶음. 연속한 번호 노선은 한 줄에 나란히, 이름 노선은 한 줄씩 쌓는다. */
export function transferMarkRows(badges: readonly TransferBadge[], m: Pick<SchematicMetrics, 'numberSize' | 'nameSize'>, measure: DiagramMeasure): TransferMarkRow[] {
  const rows: TransferMarkRow[] = []
  for (const badge of badges) {
    const numeric = /^\d+$/.test(badge.text), size = numeric ? m.numberSize : m.nameSize, previous = rows.at(-1)
    const text = diagramLineName(badge)
    const item = { text, color: badge.color, width: Math.ceil(measure(text, size, 700)) }
    if (numeric && previous && previous.size === m.numberSize && /^\d+$/.test(previous.items[0].text)) previous.items.push(item)
    else rows.push({ size, items: [item] })
  }
  return rows
}
export const transferMarkRowsHeight = (rows: readonly TransferMarkRow[]) => rows.reduce((height, row) => height + row.size * 1.15, 0)
export const transferMarkRowWidth = (row: TransferMarkRow, fontSize: number) => row.items.reduce((sum, item) => sum + item.width, 0) + (row.items.length - 1) * fontSize * .22
export const transferMarkRowsWidth = (rows: readonly TransferMarkRow[], fontSize: number) => rows.reduce((width, row) => Math.max(width, transferMarkRowWidth(row, fontSize)), 0)

/** 노선명 묶음을 edge 에 맞추고(기본은 오른쪽 끝, align 'left' 면 왼쪽 끝) top 에서 아래로 쌓는다. */
export function placeTransferMarkRows(rows: readonly TransferMarkRow[], edge: number, top: number, fontSize: number, align: 'left' | 'right' = 'right'): SchematicText[] {
  const texts: SchematicText[] = []
  for (const row of rows) {
    const rowHeight = row.size * 1.15
    let left = align === 'left' ? edge : edge - transferMarkRowWidth(row, fontSize)
    for (const item of row.items) {
      texts.push({ text: item.text, color: item.color, size: row.size, box: { x: left, y: top + (rowHeight - row.size) / 2, width: item.width, height: row.size } })
      left += item.width + fontSize * .22
    }
    top += rowHeight
  }
  return texts
}

const NAME_SUFFIXES = ['미디어시티', '인더스파크', '문화공원', '사거리', '삼거리', '오거리', '터미널', '대학교', '입구', '청사', '공원', '시티', '파크', '병원', '시청', '구청', '광장', '시장', '대학', '단지', '센터']
/**
 * 참고 노선도처럼 7글자 이상 역명만 의미 단위로 두 줄에 나눈다(예: 디지털/미디어시티, 동대문역사/문화공원).
 * 공백이 있으면 가운데에 가까운 공백, 아니면 알려진 끝말, 없으면 가운데에서 나눈다. 6글자 이하는 한 줄이다.
 */
export function stationLabelLines(name: string): string[] {
  const chars = [...name]
  if (chars.filter(char => !/\s/.test(char)).length < 7) return [name]
  const spaces = chars.flatMap((char, index) => /\s/.test(char) ? [index] : [])
  if (spaces.length) {
    const at = spaces.reduce((best, index) => Math.abs(index - chars.length / 2) < Math.abs(best - chars.length / 2) ? index : best)
    return [chars.slice(0, at).join('').trim(), chars.slice(at + 1).join('').trim()].filter(Boolean)
  }
  const suffix = NAME_SUFFIXES.find(item => name.endsWith(item) && chars.length - [...item].length >= 2)
  const at = suffix ? chars.length - [...suffix].length : Math.ceil(chars.length / 2)
  return [chars.slice(0, at).join(''), chars.slice(at).join('')]
}

const unit = (a: Point, b: Point): Point => { const length = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / length, y: (b.y - a.y) / length } }
/** 화면 좌표(y 아래)에서 진행 방향의 오른쪽. */
const rightOf = (direction: Point): Point => ({ x: -direction.y, y: direction.x })

/** 직각으로만 꺾이는 경로를 진행 방향 오른쪽으로 평행 이동한다. 안쪽 모서리는 반경을 줄이고 바깥은 늘린다. */
export function offsetSchematicPath(vertices: readonly Point[], corner: number, offset: number): { vertices: Point[]; radii: number[] } {
  const result: Point[] = [], radii: number[] = []
  vertices.forEach((vertex, index) => {
    const incoming = index > 0 ? unit(vertices[index - 1], vertex) : null, outgoing = index + 1 < vertices.length ? unit(vertex, vertices[index + 1]) : null
    const normals = [incoming, outgoing].filter((item): item is Point => !!item).map(rightOf)
    result.push({ x: vertex.x + offset * normals.reduce((sum, normal) => sum + normal.x, 0), y: vertex.y + offset * normals.reduce((sum, normal) => sum + normal.y, 0) })
    radii.push(incoming && outgoing ? (incoming.x * outgoing.y - incoming.y * outgoing.x > 0 ? corner - offset : corner + offset) : 0)
  })
  return { vertices: result, radii }
}
