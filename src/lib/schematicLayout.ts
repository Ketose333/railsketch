import type { ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import type { Rect } from './routeImage'
import { centerSingleSchematic, singleSchematicArtworkBounds } from './schematicSpacing'
import {
  EXPRESS_COLORS, EXPRESS_LOCAL_TEXT, exportedServiceLines, isOwnFamilyRoute, offsetSchematicPath, placeTransferMarkRows, routeDiagramName, schematicAreas, schematicMetrics, schematicStations,
  stationLabelLines, stationTransferBadges, terminalBadgeLines, transferMarkRows, transferMarkRowsHeight, transferMarkRowsWidth, transferMarks,
  type DiagramMeasure, type Point, type SchematicText, type TransferMark,
} from './diagramGrammar'

export type SchematicStop = { station: ScenarioStation; x: number; y: number; linked: boolean; label: Rect; labelLines: string[]; marks: TransferMark[]; markLabels: SchematicText[] }
/** 같은 물리 노선 위의 급행 정차 패턴. 그림 표시용이며 운행 가정 자체는 바꾸지 않는다. */
export type ExpressService = { name: string; stopStationIds: readonly string[] }
/** entry/exit: 각역정차 구간과 만나는 합류역에서 본선으로 붙는 S자 곡선(시작점, 제어점, 중점, 제어점). */
export type ExpressLine = { name: string; color: string; offset: number; vertices: Point[]; radii: number[]; entry?: Point[]; exit?: Point[]; stops: Point[]; labels: SchematicText[] }
export type TerminalBadge = Point & { radius: number; size: number; lines: string[]; lineHeight: number }
export type SchematicLayout = { stops: SchematicStop[]; excluded: number; columns: number; rows: number; step: number; radius: number; transferRadius: number; lineWidth: number; fontSize: number; markWidth: number; legend: Rect; path: Point[]; corner: number; terminals: TerminalBadge[]; express: ExpressLine[]; expressWidth: number; expressRadius: number }

/**
 * 세로 열로 내려갔다 올라오는 단일 노선도. 역명은 오른쪽, 환승 표식은 왼쪽 45° 막대와 노선색 이름,
 * 급행은 진행 방향 오른쪽의 가는 평행선과 정차역 원으로 그린다. 그림 좌표는 실제 좌표·운행 자료를 바꾸지 않는다.
 */
export function schematicLayout(route: ScenarioRoute, baseline: Pick<Baseline, 'stations' | 'lines'>, area: Rect, fontSize: number, measure: DiagramMeasure, express: readonly ExpressService[] = [], routes: readonly ScenarioRoute[] = []): SchematicLayout {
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
  const exportedServices = exportedServiceLines(stations, baseline)
  const names = stations.map(station => station.name.trim() || '이름 없는 역'), ownName = routeDiagramName(route)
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
  const transfer = { routeId: route.id, ownName, ownFamily: isOwnFamilyRoute(stations, ownName, baseline, exportedServices), baseline, exportedServices, routes }
  const prepared = stations.map((station, index) => {
    const linked = !!station.connectsToStationId || !!station.interchangeId
    const badges = stationTransferBadges(station, transfer)
    const marks = transferMarks(badges, m), rows = transferMarkRows(badges, m, measure)
    const blockHeight = transferMarkRowsHeight(rows)
    const notes = expressNotes.get(index) ?? []
    const expressWidth = notes.reduce((width, item) => Math.max(width, Math.ceil(measure(item.text, m.expressLabelSize, 700))), 0)
    const width = Math.max(...nameLines[index].map(line => Math.ceil(measure(line, F, linked ? 700 : 500))))
    return { station, linked, width, lines: nameLines[index], marks, rows, blockHeight, notes, expressWidth }
  })
  type Prepared = typeof prepared[number]
  const markRight = (stop: Prepared) => Math.min(...stop.marks.map(mark => mark.from.x - m.markWidth / 2), services.length ? -(outer + m.expressRadius + F * .2) : Infinity) - F * .18
  const markBottom = (stop: Prepared) => Math.max(...stop.marks.map(mark => mark.from.y))
  const markBlockLeft = (stop: Prepared) => markRight(stop) - transferMarkRowsWidth(stop.rows, F)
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
      const marks = stop.marks.map(mark => clearOfLabel(mark, { left: offset - F * .15, half: height / 2 - F * .2 }, m.markWidth, m.transferRadius)).map(mark => ({ ...mark, from: { x: x + mark.from.x, y: y + mark.from.y }, to: { x: x + mark.to.x, y: y + mark.to.y } }))
      const markLabels = stop.rows.length ? placeTransferMarkRows(stop.rows, x + markRight(stop), y + blockBottom(stop) - stop.blockHeight, F) : []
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
    const terminalSize = numbered ? m.terminalRadius * (lines[0].length > 1 ? 1.05 : 1.4) : Math.max(6, Math.min(m.terminalRadius * .68, m.terminalRadius * 1.45 / (lines.length * 1.05)))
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

/**
 * 막대 위쪽(오른쪽 위) 끝이 역명 상자에 들어가면 그 직전에서 자른다(#97). 참고 노선도는 막대가 역 중심 양쪽으로 같은 길이지만,
 * 여러 노선 막대는 수직으로 나란히 밀려 아래쪽 막대의 위 끝이 역명에 닿는다. 역명은 글자 잉크 높이(상자 위아래 0.2F 안쪽)로 본다. 역 기호 밖으로는 최소한 나오게 둔다. 좌표는 역 중심 기준이다.
 */
function clearOfLabel(mark: TransferMark, label: { left: number; half: number }, width: number, minimum: number): TransferMark {
  const length = Math.hypot(mark.to.x - mark.from.x, mark.to.y - mark.from.y)
  if (!length) return mark
  const u = { x: (mark.to.x - mark.from.x) / length, y: (mark.to.y - mark.from.y) / length }
  const n = { x: -u.y * width / 2, y: u.x * width / 2 }
  const inside = (p: Point) => p.x >= label.left && Math.abs(p.y) <= label.half
  // 역 중심에 가장 가까운 막대 위 지점부터 바깥으로 훑는다.
  const startAt = Math.max(0, -(mark.from.x * u.x + mark.from.y * u.y))
  const stride = Math.max(.25, width / 8)
  for (let t = startAt; t <= length; t += stride) {
    const c = { x: mark.from.x + u.x * t, y: mark.from.y + u.y * t }
    if ([c, { x: c.x + n.x, y: c.y + n.y }, { x: c.x - n.x, y: c.y - n.y }].some(inside)) {
      const end = Math.max(t - stride, startAt + minimum)
      return end >= length ? mark : { ...mark, to: { x: mark.from.x + u.x * end, y: mark.from.y + u.y * end } }
    }
  }
  return mark
}
