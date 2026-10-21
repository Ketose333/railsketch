import { isOfficialColor, LINE_COLORS, NEUTRAL_LINE_COLOR } from '../config'
import type { ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import type { Rect } from './routeImage'
import { schematicLineDisplayName, type NamedLine } from './lineDisplayName'
import { stationComplexLineIds } from './stationComplexes'
import { centerSingleSchematic, schematicSpacing, singleStationExtent } from './schematicSpacing'

/** filled: 공식색 또는 같은 계통 준용색이 있어 배지를 그 색으로 채운다. official 은 출처 문서가 그 노선을 직접 지정한 색인지만 뜻한다. */
export type TransferBadge = { lineId: string; text: string; color: string; dashed: boolean; official: boolean; filled: boolean }
export type PlacedBadge = TransferBadge & { box: Rect; lines: string[]; lineHeight: number; shape: 'circle' | 'pill' }
export type SchematicStop = { station: ScenarioStation; x: number; y: number; label: Rect; badges: PlacedBadge[] }
export type SchematicLayout = { stops: SchematicStop[]; excluded: number; columns: number; rows: number; radius: number; transferRadius: number; lineWidth: number; fontSize: number; badgeSize: number; legend: Rect; turns?: { left: number; right: number } }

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

/** 역명 폭으로 칸 수를 정하고 배지를 칸 안에서 감싼다. 실제 높이로 모든 행의 동일 간격을 예약한다. */
export function schematicLayout(route: ScenarioRoute, baseline: Pick<Baseline, 'stations' | 'lines'>, area: Rect, fontSize: number, measure: (text: string, size: number, weight?: 500 | 700) => number): SchematicLayout {
  const { content, legend } = schematicAreas(area, fontSize)
  area = content
  const stations = schematicStations(route)
  if (stations.length < 2) throw Error('노선도는 선에 붙은 정차역이 2개 이상 있어야 만들 수 있습니다.')
  const badgeSize = Math.max(12, Math.round(fontSize * .8))
  const radius = Math.max(4, fontSize * .25)
  const lineWidth = Math.max(4, fontSize * .28)
  const transferRadius = Math.max(7, radius * 1.7)
  const { gap, labelHeight } = schematicSpacing(fontSize)
  const maxExtent = singleStationExtent(transferRadius, true)
  const exportedLineIds = new Set(stations.flatMap(station => {
    const connected = baseline.stations.find(item => item.id === station.connectsToStationId)
    return connected ? stationComplexLineIds(connected, baseline.stations) : []
  }))
  const exportedServices = baseline.lines.filter(line => exportedLineIds.has(line.id))
  const prepared = stations.map(station => ({ station, width: Math.ceil(measure(station.name.trim() || '이름 없는 역', fontSize, station.connectsToStationId || station.interchangeId ? 700 : 500)), badges: transferBadges(station, baseline, exportedServices) }))
  // 첫 열 후보부터 배지의 가장 넓은 한 글자와 좌우 여백을 확보한다.
  const minimumBadgeWidth = prepared.reduce((maximum, stop) => stop.badges.reduce((width, badge) => /^\d+$/.test(badge.text) ? Math.max(width, Math.ceil(measure(badge.text, badgeSize)) + badgeSize, Math.ceil(badgeSize * 1.35) + badgeSize / 2) : [...badge.text].reduce((widest, char) => Math.max(widest, Math.ceil(measure(char, badgeSize)) + badgeSize), width), maximum), 0)
  const contentWidth = prepared.reduce((maximum, stop) => Math.max(maximum, stop.width), Math.max(transferRadius * 2, minimumBadgeWidth))
  const slotWidth = contentWidth + gap * 2
  const maxColumns = Math.min(stations.length, Math.floor(area.width / slotWidth))
  if (maxColumns < 2) throw Error('역명이 너무 길어 노선도에 담을 수 없습니다. 이름을 줄이거나 더 큰 이미지 크기를 선택해 주세요.')
  const lineHeight = Math.ceil(badgeSize * 1.3)
  const prepareBadges = (columns: number) => prepared.map(stop => stop.badges.map(badge => {
    const lines = /^\d+$/.test(badge.text) ? [badge.text] : wrapBadgeText(badge.text, area.width / columns - gap * 2 - badgeSize, text => measure(text, badgeSize))
    const width = Math.ceil(lines.reduce((maximum, line) => Math.max(maximum, measure(line, badgeSize)), 0)) + badgeSize
    const height = lines.length * lineHeight + badgeSize / 2
    const shape = /^\d+$/.test(badge.text) ? 'circle' as const : 'pill' as const
    const diameter = Math.max(width, height)
    return { ...badge, lines, lineHeight, shape, width: shape === 'circle' ? diameter : width, height: shape === 'circle' ? diameter : height }
  }))
  const badgeRows = (badges: ReturnType<typeof prepareBadges>[number], columns: number) => {
    const available = area.width / columns - gap * 2
    const rows: typeof badges[] = []
    let row: typeof badges = [], width = 0
    for (const badge of badges) {
      if (row.length && width + gap + badge.width > available) { rows.push(row); row = []; width = 0 }
      width += (row.length ? gap : 0) + badge.width
      row.push(badge)
    }
    if (row.length) rows.push(row)
    return rows
  }
  // 역명과 배지가 들어가면 한 줄을 우선한다. 폭이 부족한 긴 노선만 다음 행으로 접는다.
  let columns = maxColumns
  let wrapped = prepareBadges(columns)
  const rowHeight = (badges: typeof wrapped) => maxExtent * 2 + gap * 3 + labelHeight + badges.reduce((maximum, items) => {
    const rows = badgeRows(items, columns)
    return Math.max(maximum, rows.reduce((height, row) => height + Math.max(...row.map(item => item.height)), 0) + Math.max(0, rows.length - 1) * gap)
  }, 0)
  let slotHeight = rowHeight(wrapped)
  while (columns > 2 && Math.ceil(stations.length / columns) * slotHeight > area.height) {
    columns--
    wrapped = prepareBadges(columns)
    slotHeight = rowHeight(wrapped)
  }
  const rows = Math.ceil(stations.length / columns)
  if (rows * slotHeight > area.height) throw Error('정차역이나 환승 노선이 많아 이 크기의 노선도에 담을 수 없습니다. 다른 이미지 크기를 선택하거나 노선을 나눠 주세요.')
  const stepX = area.width / columns
  const startY = area.y + (area.height - rows * slotHeight) / 2
  const stops = prepared.map((stop, index) => {
    const row = Math.floor(index / columns)
    const column = row % 2 === 0 ? index % columns : columns - 1 - index % columns
    const x = area.x + stepX * (column + .5)
    const y = startY + row * slotHeight + gap + labelHeight + maxExtent
    const linked = !!stop.station.connectsToStationId || !!stop.station.interchangeId
    const extent = singleStationExtent(linked ? transferRadius : radius, linked)
    const label = { x: x - stop.width / 2, y: y - extent - gap - labelHeight, width: stop.width, height: labelHeight }
    let badgeY = y + extent + gap
    const badges = badgeRows(wrapped[index], columns).flatMap(row => {
      const rowWidth = row.reduce((width, badge) => width + badge.width, 0) + (row.length - 1) * gap
      const rowHeight = Math.max(...row.map(badge => badge.height))
      let badgeX = x - rowWidth / 2
      const placed = row.map(badge => {
        const box = { x: badgeX, y: badgeY + (rowHeight - badge.height) / 2, width: badge.width, height: badge.height }
        badgeX += badge.width + gap
        return { ...badge, box }
      })
      badgeY += rowHeight + gap
      return placed
    })
    return { station: stop.station, x, y, label, badges }
  })
  const turns = { left: area.x + (lineWidth + 1.5) / 2, right: area.x + area.width - (lineWidth + 1.5) / 2 }
  return centerSingleSchematic({ stops, excluded: route.stations.length - stations.length, columns, rows, radius, transferRadius, lineWidth, fontSize, badgeSize, legend, turns }, area)
}
