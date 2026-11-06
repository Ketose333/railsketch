import { isOfficialColor, LINE_COLORS, NEUTRAL_LINE_COLOR, VIRTUAL_LINE_COLOR } from '../config'
import type { ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import type { Rect } from './routeImage'
import { schematicLineDisplayName, type NamedLine } from './lineDisplayName'
import { stationComplexLineIds } from './stationComplexes'
import { centerSingleSchematic, schematicSpacing, singleSchematicArtworkBounds } from './schematicSpacing'

/** filled: 공식색 또는 같은 계통 준용색이 있어 배지를 그 색으로 채운다. official 은 출처 문서가 그 노선을 직접 지정한 색인지만 뜻한다. */
export type TransferBadge = { lineId: string; text: string; color: string; dashed: boolean; official: boolean; filled: boolean }
export type PlacedBadge = TransferBadge & { box: Rect; lines: string[]; lineHeight: number; shape: 'circle' | 'pill' }
export type Point = { x: number; y: number }
/** 환승역을 지나는 45° 노선색 막대. from 은 왼쪽 아래 끝, to 는 오른쪽 위 끝이다. */
export type TransferMark = TransferBadge & { from: Point; to: Point }
export type SchematicText = { text: string; color: string; size: number; box: Rect }
export type SchematicStop = { station: ScenarioStation; x: number; y: number; linked: boolean; label: Rect; labelLines: string[]; marks: TransferMark[]; markLabels: SchematicText[] }
/** 같은 물리 노선 위의 급행 정차 패턴. 그림 표시용이며 운행 가정 자체는 바꾸지 않는다. */
export type ExpressService = { name: string; stopStationIds: readonly string[] }
/** entry/exit: 각역정차 구간과 만나는 합류역에서 본선으로 붙는 S자 곡선(시작점, 제어점, 중점, 제어점). */
export type ExpressLine = { name: string; color: string; offset: number; vertices: Point[]; radii: number[]; entry?: Point[]; exit?: Point[]; stops: Point[]; labels: SchematicText[] }
export type TerminalBadge = Point & { radius: number; size: number; lines: string[]; lineHeight: number }
/** 참고 노선도처럼 급행 계통마다 다른 색을 쓴다(빨강·주황·초록·보라). */
export const EXPRESS_COLORS = ['#ff0000', '#ff7a00', '#00843d', '#8b3fb5'] as const
export const EXPRESS_COLOR = EXPRESS_COLORS[0]
export const EXPRESS_LOCAL_TEXT = '이후 각역정차'
export type SchematicLayout = { stops: SchematicStop[]; excluded: number; columns: number; rows: number; step: number; radius: number; transferRadius: number; lineWidth: number; fontSize: number; markWidth: number; legend: Rect; path: Point[]; corner: number; terminals: TerminalBadge[]; express: ExpressLine[]; expressWidth: number; expressRadius: number }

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
  'korail-daegyeong': '대경', 'busan-gimhae-lrt': '부산김해', 'korail-donghae-metro': '동해',
}
/** 등록된 계통 약칭, 없으면 단일 이름의 끝 '선'만 생략한다(지선·괄호 표기는 원문 유지). */
export function diagramLineName(badge: Pick<TransferBadge, 'lineId' | 'text'>): string {
  if (/^\d+$/.test(badge.text)) return badge.text
  return DIAGRAM_LINE_NAMES[badge.lineId] ?? (/^[^\s()]+[^지\s]선$/.test(badge.text) ? badge.text.slice(0, -1) : badge.text)
}

/** 노선도 양식의 비율. 역명 글자 크기 F를 기준으로 선·기호·환승 표식·급행선을 함께 키운다. */
export function schematicMetrics(fontSize: number, expressCount = 0) {
  const F = fontSize, expressOffsets = Array.from({ length: expressCount }, (_, index) => F * (.82 + index * .45))
  const corner = Math.max(F * 1.6, (expressOffsets.at(-1) ?? 0) + F * .45)
  return {
    radius: Math.max(3.5, F * .28), transferRadius: Math.max(5, F * .36), lineWidth: Math.max(4, F * .44),
    markWidth: Math.max(2.5, F * .2), markLow: F * 1.45, markHigh: F * 1.05, markSpacing: Math.max(2.5, F * .2),
    labelOffset: F * 1.06, labelHeight: Math.ceil(F * 1.4), expressOffsets, expressWidth: Math.max(1.5, F * .08), expressRadius: Math.max(3, F * .16),
    corner, turnDepth: corner + F * .5, stepMin: F * 2.4, stepMax: F * 3, columnGap: F * 1.2, terminalRadius: Math.max(10, F * .75),
    numberSize: Math.max(10, F * 1.1), nameSize: Math.max(10, F * .72), expressLabelSize: Math.max(10, F * .55),
  }
}

/** 종점 원형 배지의 노선 약칭. 'N호선'은 번호, 그 밖에는 끝의 '선'만 떼고 글자를 줄로 나눈다. */
export function terminalBadgeLines(name: string): string[] {
  const trimmed = name.trim(), numbered = trimmed.match(/^(\d+)호선$/)
  const chars = [...(numbered ? numbered[1] : trimmed.replace(/선$/, '') || trimmed || '노선')]
  const count = chars.length <= 2 ? 1 : chars.length <= 6 ? 2 : 3, per = Math.ceil(chars.length / count)
  return Array.from({ length: Math.ceil(chars.length / per) }, (_, index) => chars.slice(index * per, (index + 1) * per).join(''))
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

type Measure = (text: string, size: number, weight?: 500 | 700) => number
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
const DIAGONAL = Math.SQRT1_2

/**
 * 세로 열로 내려갔다 올라오는 단일 노선도. 역명은 오른쪽, 환승 표식은 왼쪽 45° 막대와 노선색 이름,
 * 급행은 진행 방향 오른쪽의 가는 평행선과 정차역 원으로 그린다. 그림 좌표는 실제 좌표·운행 자료를 바꾸지 않는다.
 */
export function schematicLayout(route: ScenarioRoute, baseline: Pick<Baseline, 'stations' | 'lines'>, area: Rect, fontSize: number, measure: Measure, express: readonly ExpressService[] = [], routes: readonly ScenarioRoute[] = []): SchematicLayout {
  const { content, legend } = schematicAreas(area, fontSize)
  const stations = schematicStations(route)
  if (stations.length < 2) throw Error('노선도는 선에 붙은 정차역이 2개 이상 있어야 만들 수 있습니다.')
  const indexOf = new Map(stations.map((station, index) => [station.id, index]))
  // 끝에서 3개 역 이상 연속 정차하는 구간은 각역정차로 보고 급행선을 그 합류역까지만 그린다. 통과역이 없으면 그리지 않는다.
  const services = express.map(service => {
    const stops = [...new Set(service.stopStationIds.filter(id => indexOf.has(id)))].map(id => indexOf.get(id)!).sort((a, b) => a - b)
    let head = 0, tail = stops.length - 1
    while (head + 1 < stops.length && stops[head + 1] === stops[head] + 1) head++
    while (tail > 0 && stops[tail - 1] === stops[tail] - 1) tail--
    const from = head >= 2 ? head : 0, to = stops.length - 1 - tail >= 2 ? tail : stops.length - 1
    return { name: service.name.trim() || '급행', stops, from, to }
  }).filter(service => service.stops.length >= 2 && service.stops.at(-1)! - service.stops[0] + 1 > service.stops.length && service.from < service.to)
  // 노선도에는 입력 순서대로 최대 4개 계통만 그린다. 나머지 운행 가정은 저장 자료에 그대로 남는다.
  services.splice(4)
  const m = schematicMetrics(fontSize, services.length), F = fontSize, outer = m.expressOffsets.at(-1) ?? 0
  const exportedLineIds = new Set(stations.flatMap(station => {
    const connected = baseline.stations.find(item => item.id === station.connectsToStationId)
    return connected ? stationComplexLineIds(connected, baseline.stations) : []
  }))
  const exportedServices = baseline.lines.filter(line => exportedLineIds.has(line.id))
  const names = stations.map(station => station.name.trim() || '이름 없는 역'), ownName = terminalBadgeLines(route.name).join('')
  const nameLines = names.map(stationLabelLines), wrappedHeight = Math.ceil(F * 2.3)
  const expressTexts = services.map(service => `${names[service.stops[0]]}~${names[service.stops.at(-1)!]} ${service.name}`)
  const expressNotes = new Map<number, { k: number; text: string }[]>()
  const note = (index: number, k: number, text: string) => expressNotes.set(index, [...(expressNotes.get(index) ?? []), { k, text }])
  services.forEach((service, k) => {
    const first = service.stops[service.from], final = service.stops[service.to], joinStart = service.from > 0, joinEnd = service.to < service.stops.length - 1
    note(!joinEnd || joinStart ? final : first, k, expressTexts[k])
    if (joinStart) note(first, k, EXPRESS_LOCAL_TEXT)
    if (joinEnd) note(final, k, EXPRESS_LOCAL_TEXT)
  })
  // 기존 노선을 그대로 옮긴 노선(같은 이름의 계통이 연결한 모든 역에 있음)은 자기 노선 표식을 뺀다. 일부 역만 이어진 같은 이름 노선은 실제 환승이므로 남긴다.
  const linkedStations = stations.filter(station => station.connectsToStationId || station.interchangeId)
  const ownFamily = linkedStations.length >= 2 && linkedStations.every(station => transferBadges(station, baseline, exportedServices).some(badge => diagramLineName(badge) === ownName))
  const prepared = stations.map((station, index) => {
    const linked = !!station.connectsToStationId || !!station.interchangeId
    // 같은 계통 약칭이 한 역에 겹치면(예: 경의중앙선·경의선 서울역 지선) 막대와 이름을 하나만 그린다.
    const family = (badge: TransferBadge) => DIAGRAM_LINE_NAMES[badge.lineId] ?? badge.lineId
    // 연결한 기존 역이 이 노선 자신(종점 배지와 같은 표기)을 포함하면 환승 표식에서는 뺀다. 연결 자료는 그대로 둔다.
    const existing = transferBadges(station, baseline, exportedServices).filter((badge, index, all) => !(ownFamily && diagramLineName(badge) === ownName) && all.findIndex(item => family(item) === family(badge)) === index)
    // 기존 노선 다음에 같은 환승 묶음의 다른 가상 노선을 둔다(#76).
    // 자기 노선과 같은 약칭(복제한 노선 등)이나 이미 그린 약칭과 겹치는 가상 노선은 한 번만 둔다.
    const shown = new Set([ownName, ...existing.map(diagramLineName)])
    const badges = [...existing, ...virtualTransferBadges(station, route.id, routes).filter(badge => { const name = diagramLineName(badge); if (shown.has(name)) return false; shown.add(name); return true })]
    const marks = badges.map((badge, k) => {
      const shift = (k - (badges.length - 1) / 2) * m.markSpacing
      const base = { x: shift * DIAGONAL, y: shift * DIAGONAL }
      return { ...badge, from: { x: base.x - m.markLow * DIAGONAL, y: base.y + m.markLow * DIAGONAL }, to: { x: base.x + m.markHigh * DIAGONAL, y: base.y - m.markHigh * DIAGONAL } }
    })
    // 연속한 번호 노선은 한 줄에 나란히, 이름 노선은 한 줄씩 쌓는다.
    const rows: { size: number; items: { text: string; color: string; width: number }[] }[] = []
    for (const badge of badges) {
      const numeric = /^\d+$/.test(badge.text), size = numeric ? m.numberSize : m.nameSize, previous = rows.at(-1)
      const text = diagramLineName(badge)
      const item = { text, color: badge.color, width: Math.ceil(measure(text, size, 700)) }
      if (numeric && previous && previous.size === m.numberSize && /^\d+$/.test(previous.items[0].text)) previous.items.push(item)
      else rows.push({ size, items: [item] })
    }
    const blockHeight = rows.reduce((height, row) => height + row.size * 1.15, 0)
    const notes = expressNotes.get(index) ?? []
    const expressWidth = notes.reduce((width, item) => Math.max(width, Math.ceil(measure(item.text, m.expressLabelSize, 700))), 0)
    const width = Math.max(...nameLines[index].map(line => Math.ceil(measure(line, F, linked ? 700 : 500))))
    return { station, linked, width, lines: nameLines[index], marks, rows, blockHeight, notes, expressWidth }
  })
  type Prepared = typeof prepared[number]
  const markRight = (stop: Prepared) => Math.min(...stop.marks.map(mark => mark.from.x - m.markWidth / 2), services.length ? -(outer + m.expressRadius + F * .2) : Infinity) - F * .18
  const markBottom = (stop: Prepared) => Math.max(...stop.marks.map(mark => mark.from.y))
  const markBlockLeft = (stop: Prepared) => markRight(stop) - stop.rows.reduce((width, row) => Math.max(width, row.items.reduce((sum, item) => sum + item.width, 0) + (row.items.length - 1) * F * .22), 0)
  // 레퍼런스처럼 노선 번호·이름 묶음의 아래 끝을 막대 아래쪽 끝 바로 밑에 맞춘다. 묶음은 위로 쌓인다.
  const blockBottom = (stop: Prepared) => markBottom(stop) + F * 1.05
  const needStep = Math.max(m.stepMin, m.labelHeight + F * .6, ...prepared.map(stop => Math.max(stop.blockHeight, stop.lines.length > 1 ? wrappedHeight : 0) + F * .25),
    ...prepared.map(stop => stop.notes.length ? (stop.lines.length > 1 ? wrappedHeight : m.labelHeight) / 2 + stop.notes.length * m.expressLabelSize * 1.25 + Math.max(m.labelHeight, wrappedHeight) / 2 + F * .2 : 0))

  const build = (columns: number, step: number): SchematicLayout => {
    const rows = Math.ceil(prepared.length / columns), down = (column: number) => column % 2 === 0
    const columnOf = (index: number) => Math.floor(index / rows)
    const labelOffset = (column: number) => services.length && !down(column) ? Math.max(m.labelOffset, outer + m.expressRadius + F * .45) : m.labelOffset
    const extents = Array.from({ length: columns }, (_, column) => {
      const members = prepared.filter((_, index) => columnOf(index) === column)
      const symbol = m.transferRadius * 1.25
      const left = Math.max(symbol, services.length && down(column) ? outer + m.expressRadius + 1 : 0, ...members.flatMap(stop => stop.marks.length ? [-Math.min(...stop.marks.map(mark => mark.from.x)) + m.markWidth / 2, -markBlockLeft(stop)] : []))
      const right = Math.max(symbol, services.length && !down(column) ? outer + m.expressRadius + 1 : 0, ...members.map(stop => labelOffset(column) + Math.max(stop.width, stop.expressWidth)), ...members.flatMap(stop => stop.marks.map(mark => mark.to.x + m.markWidth / 2)))
      return { left, right }
    })
    const xs: number[] = []
    extents.forEach((extent, column) => xs.push(column ? xs[column - 1] + Math.max(extents[column - 1].right + m.columnGap + extent.left, 2 * (m.corner + outer) + F * .5) : extent.left))
    // 아래 접힘은 환승 노선명 블록보다 아래로 지나가게 한다.
    const below = Math.max(0, ...prepared.map((stop, index) => stop.marks.length && (index % rows === (columnOf(index) % 2 === 0 ? rows - 1 : 0)) ? blockBottom(stop) + F * .3 + m.lineWidth / 2 : 0))
    const turnTop = -m.turnDepth, turnBottom = (rows - 1) * step + Math.max(m.turnDepth, below)
    const point = (index: number): Point => {
      const column = columnOf(index), within = index % rows
      return { x: xs[column], y: (down(column) ? within : rows - 1 - within) * step }
    }
    const turns = (from: number, to: number) => {
      const result: Point[] = []
      for (let column = columnOf(from); column < columnOf(to); column++) {
        const y = down(column) ? turnBottom : turnTop
        result.push({ x: xs[column], y }, { x: xs[column + 1], y })
      }
      return result
    }
    const last = prepared.length - 1, lastColumn = columnOf(last)
    const terminalDistance = Math.max(step, m.terminalRadius + m.transferRadius + F * .9)
    const start = point(0), end = point(last)
    const startTerminal = { x: start.x, y: start.y - terminalDistance }, endTerminal = { x: end.x, y: end.y + (down(lastColumn) ? terminalDistance : -terminalDistance) }
    const stops: SchematicStop[] = prepared.map((stop, index) => {
      const { x, y } = point(index), offset = labelOffset(columnOf(index))
      const height = stop.lines.length > 1 ? wrappedHeight : m.labelHeight
      const label = { x: x + offset, y: y - height / 2, width: stop.width, height }
      const marks = stop.marks.map(mark => ({ ...mark, from: { x: x + mark.from.x, y: y + mark.from.y }, to: { x: x + mark.to.x, y: y + mark.to.y } }))
      const markLabels: SchematicText[] = []
      if (stop.rows.length) {
        const right = x + markRight(stop)
        let top = y + blockBottom(stop) - stop.blockHeight
        for (const row of stop.rows) {
          const rowHeight = row.size * 1.15
          let left = right - (row.items.reduce((sum, item) => sum + item.width, 0) + (row.items.length - 1) * F * .22)
          for (const item of row.items) {
            markLabels.push({ text: item.text, color: item.color, size: row.size, box: { x: left, y: top + (rowHeight - row.size) / 2, width: item.width, height: row.size } })
            left += item.width + F * .22
          }
          top += rowHeight
        }
      }
      return { station: stop.station, x, y, linked: stop.linked, label, labelLines: stop.lines, marks, markLabels }
    })
    const direction = (index: number): Point => ({ x: 0, y: down(columnOf(index)) ? 1 : -1 })
    const expressLines: ExpressLine[] = services.map((service, k) => {
      const offset = m.expressOffsets[k], first = service.stops[service.from], final = service.stops[service.to], color = EXPRESS_COLORS[k % EXPRESS_COLORS.length]
      const shifted = offsetSchematicPath([point(first), ...turns(first, final), point(final)], m.corner, offset)
      const side = (index: number) => down(columnOf(index)) ? -offset : offset
      // 합류역에서 한 칸 안의 S자 곡선으로 본선과 잇는다. 기본은 각역정차 구간 쪽이며, 그쪽 역이 다른 열이면 반대쪽으로 잇고 합류역 정차 원을 남긴다.
      const join = (index: number, entering: boolean) => {
        const d = direction(index).y, length = step * .75, x = point(index).x, y = point(index).y
        const before = columnOf(index - 1) === columnOf(index) && index > 0, after = index + 1 < prepared.length && columnOf(index + 1) === columnOf(index)
        // 급행선이 본선에서 갈라지는(entering) 경우 기본은 진행 방향 앞, 합쳐지는 경우 기본은 진행 방향 뒤에서 곡선을 둔다.
        const primary = entering ? after : before, fallback = entering ? before : after
        if (!primary && !fallback) return undefined
        const atStation = primary, main = { x, y: atStation ? y : y + (entering ? -d : d) * length }, branch = { x: x + side(index), y: atStation ? y + (entering ? d : -d) * length : y }
        const from = entering ? main : branch, to = entering ? branch : main, half = (to.y - from.y) / 2
        return { curve: [from, { x: from.x, y: from.y + half }, { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, { x: to.x, y: to.y - half }, to], keepsStop: !atStation, branch }
      }
      const entry = service.from > 0 ? join(first, true) : undefined, exit = service.to < service.stops.length - 1 ? join(final, false) : undefined
      if (entry) shifted.vertices[0] = entry.branch
      if (exit) shifted.vertices[shifted.vertices.length - 1] = exit.branch
      const drawn = service.stops.slice(service.from, service.to + 1).filter(index => !(entry && !entry.keepsStop && index === first) && !(exit && !exit.keepsStop && index === final))
      const size = m.expressLabelSize
      const labels = [first, final].filter((index, position, all) => all.indexOf(index) === position).flatMap(index => prepared[index].notes.flatMap((item, order) => item.k === k ? [{ text: item.text, color, size, box: { x: stops[index].label.x, y: stops[index].label.y + stops[index].label.height + order * size * 1.25, width: Math.ceil(measure(item.text, size, 700)), height: size } }] : []))
      return {
        name: service.name, color, offset, vertices: shifted.vertices, radii: shifted.radii,
        ...(entry && { entry: entry.curve.slice(0, 4) }), ...(exit && { exit: exit.curve.slice(1) }),
        stops: drawn.map(index => { const p = point(index); return { x: p.x + side(index), y: p.y } }), labels,
      }
    })
    // 번호 노선은 레퍼런스처럼 원 안에 큰 숫자 하나, 이름 노선은 작은 글자 여러 줄.
    const lines = terminalBadgeLines(route.name), numbered = lines.length === 1 && /^\d+$/.test(lines[0])
    const terminalSize = numbered ? m.terminalRadius * (lines[0].length > 1 ? 1.05 : 1.4) : Math.max(6, Math.min(m.terminalRadius * .62, m.terminalRadius * 1.45 / (lines.length * 1.05)))
    const terminal = (p: Point): TerminalBadge => ({ ...p, radius: m.terminalRadius, size: terminalSize, lines, lineHeight: terminalSize * 1.05 })
    return { stops, excluded: route.stations.length - stations.length, columns, rows, step, radius: m.radius, transferRadius: m.transferRadius, lineWidth: m.lineWidth, fontSize, markWidth: m.markWidth, legend, path: [startTerminal, ...turns(0, last), endTerminal], corner: m.corner, terminals: [terminal(startTerminal), terminal(endTerminal)], express: expressLines, expressWidth: m.expressWidth, expressRadius: m.expressRadius }
  }
  const fits = (diagram: SchematicLayout) => { const bounds = singleSchematicArtworkBounds(diagram); return bounds.width <= content.width + 1e-7 && bounds.height <= content.height + 1e-7 }
  for (let columns = 1; columns <= prepared.length; columns++) {
    const diagram = build(columns, needStep), bounds = singleSchematicArtworkBounds(diagram)
    if (bounds.width > content.width + 1e-7) {
      if (columns === 1) throw Error('역명이 너무 길어 노선도에 담을 수 없습니다. 이름을 줄이거나 더 큰 이미지 크기를 선택해 주세요.')
      break
    }
    if (bounds.height > content.height + 1e-7) continue
    // 남는 높이는 역 간격으로 나눠 레퍼런스처럼 고르게 벌린다.
    const spread = diagram.rows > 1 ? Math.min(m.stepMax, needStep + (content.height - bounds.height) / (diagram.rows - 1)) : needStep
    const spaced = spread > needStep ? build(columns, spread) : diagram
    return centerSingleSchematic(fits(spaced) ? spaced : diagram, content)
  }
  throw Error('정차역이나 환승 노선이 많아 이 크기의 노선도에 담을 수 없습니다. 다른 이미지 크기를 선택하거나 노선을 나눠 주세요.')
}
