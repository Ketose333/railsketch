import type { ScenarioRoute } from '../types'
import { parseOperationProfile, profileIsStale, profileLabel, profileStopIds, serviceKey, type OperationProfile } from './operationsAnalysis'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout, type Rect } from './routeImage'
import { routeColor } from './scenario'
import { drawSchematicStation, schematicRouteCasing, SCHEMATIC_ATTRIBUTION } from './schematicImage'
import { schematicAreas, wrapBadgeText } from './schematicLayout'
import { schematicSpacing } from './schematicSpacing'
import { textBoxPosition } from './textLayout'
import type { Theme } from './theme'

type Measure = (text: string, size: number, weight?: 500 | 700) => number
type PatternStation = { id: string; name: string; lines: string[]; label: Rect; x: number; weight: 500 | 700 }
type PatternService = { key: string; label: string; kind: 'local' | 'express'; kindLabel: string; labelLines: string[]; labelBox: Rect; y: number; stops: { stationId: string; x: number; y: number; stops: boolean }[] }
export type ServicePatternLayout = { routeId: string; color: string; fontSize: number; radius: number; lineHeight: number; legend: Rect; blocks: { stations: PatternStation[]; services: PatternService[]; range: string; rangeBox: Rect }[] }
const SPACE_ERROR = '운행 패턴을 이 이미지 크기에 담을 수 없습니다. 더 큰 이미지 크기를 선택하거나 노선·서비스를 나눠 주세요.'

function currentProfiles(route: ScenarioRoute, profiles: readonly OperationProfile[]): OperationProfile[] {
  if (!Array.isArray(profiles) || profiles.length > 50 || route.stations.length < 2 || route.stations.length > 500) throw Error('운행 패턴의 노선·서비스 수를 확인해 주세요.')
  const selected = profiles.filter(profile => profile.routeId === route.id).map(profile => parseOperationProfile(profile))
  if (!selected.length) throw Error('이 노선의 운행 가정을 먼저 적용해 주세요.')
  const keys = new Set<string>()
  let coordinates = 0
  for (const profile of selected) {
    if (profileIsStale(profile, route)) throw Error('노선·정차 패턴이 바뀌었습니다. 운행 가정을 재검토해 주세요.')
    const key = serviceKey(profile)
    if (keys.has(key)) throw Error('중복된 운행 서비스가 있습니다.')
    keys.add(key)
    coordinates += profile.basis.geometry.coordinates.length
  }
  if (coordinates > 20000) throw Error('운행 패턴의 선형 좌표 수가 지원 범위를 넘습니다.')
  return selected
}

/** 실제 글꼴 로드/내장에 필요한 원문. timestamps·자료·시설을 생성하거나 바꾸지 않는다. */
export function servicePatternTexts(route: ScenarioRoute, profiles: readonly OperationProfile[]): string[] {
  return [route.name, ...route.stations.map(station => station.name.trim() || '이름 없는 역'), ...currentProfiles(route, profiles).map(profileLabel), '일반', '급행', '정차', '통과', '0123456789–/', SCHEMATIC_ATTRIBUTION]
}

/** 한 물리노선의 저장된 역 순서를 공통 열로 사용한다. 평행 서비스 행은 시설·환승 관계가 아니다. */
export function servicePatternLayout(route: ScenarioRoute, profiles: readonly OperationProfile[], bounds: Rect, fontSize: number, measure: Measure): ServicePatternLayout {
  if (![bounds.x, bounds.y, bounds.width, bounds.height, fontSize].every(Number.isFinite) || bounds.width <= 0 || bounds.height <= 0 || fontSize < 8 || fontSize > 256) throw Error(SPACE_ERROR)
  const selected = currentProfiles(route, profiles)
  const { content: area, legend } = schematicAreas(bounds, fontSize), { gap } = schematicSpacing(fontSize)
  const radius = Math.max(4, fontSize * .25), lineHeight = Math.ceil(fontSize * 1.4)
  const sidebar = Math.min(fontSize * 8, area.width * .3), labelWidth = sidebar - gap * 2
  const trackWidth = area.width - sidebar, minCell = fontSize * 4 + gap * 2
  const maxColumns = Math.min(route.stations.length, Math.floor(trackWidth / minCell))
  if (maxColumns < 2 || labelWidth < fontSize * 2) throw Error(SPACE_ERROR)
  const measured = (text: string, weight: 500 | 700) => {
    const width = measure(text, fontSize, weight)
    if (!Number.isFinite(width) || width < 0 || width > 1e6) throw Error(SPACE_ERROR)
    return width
  }
  const wrap = (text: string, width: number, weight: 500 | 700) => {
    try { return wrapBadgeText(text, width, line => measured(line, weight)) } catch { throw Error(SPACE_ERROR) }
  }
  const services = selected.map(profile => {
    const label = profileLabel(profile), kind = profile.serviceKind ?? 'local', kindName = kind === 'express' ? '급행' : '일반'
    const labelLines = wrap(label, labelWidth, 700), kindLabel = label.includes(kindName) ? '' : kindName
    return { key: serviceKey(profile), label, kind, kindLabel, labelLines, height: Math.max(lineHeight * (labelLines.length + (kindLabel ? 1 : 0)) + gap, radius * 2 + gap * 2), stops: new Set(profileStopIds(profile)) }
  })
  const serviceHeight = services.reduce((sum, service) => sum + service.height, 0)
  if (serviceHeight + lineHeight + gap > area.height) throw Error(SPACE_ERROR)
  for (let columns = maxColumns; columns >= 2; columns--) {
    const step = trackWidth / columns, stationWidth = step - gap * 2
    const groups: { stations: { id: string; name: string; lines: string[]; weight: 500 | 700 }[]; headerHeight: number; height: number; index: number }[] = []
    for (let start = 0; start < route.stations.length; start += columns) {
      const stations = route.stations.slice(start, start + columns).map(station => {
        const name = station.name.trim() || '이름 없는 역', weight = station.interchangeId || station.connectsToStationId ? 700 as const : 500 as const
        return { id: station.id, name, weight, lines: wrap(name, stationWidth, weight) }
      })
      const headerHeight = Math.max(...stations.map(station => station.lines.length)) * lineHeight
      groups.push({ stations, headerHeight, height: headerHeight + gap + serviceHeight, index: start })
    }
    const height = groups.reduce((sum, group) => sum + group.height, 0) + (groups.length - 1) * gap * 2
    if (height > area.height) continue
    let y = area.y + (area.height - height) / 2
    const blocks = groups.map(group => {
      const top = y
      const stations = group.stations.map((station, i) => ({ ...station, x: area.x + sidebar + step * (i + .5), label: { x: area.x + sidebar + step * i + gap, y: top, width: stationWidth, height: group.headerHeight } }))
      let rowY = top + group.headerHeight + gap
      const rows = services.map(service => {
        const center = rowY + service.height / 2, labelBox = { x: area.x, y: rowY, width: labelWidth, height: service.height }
        rowY += service.height
        return { key: service.key, label: service.label, kind: service.kind, kindLabel: service.kindLabel, labelLines: service.labelLines, labelBox, y: center, stops: stations.map(station => ({ stationId: station.id, x: station.x, y: center, stops: service.stops.has(station.id) })) }
      })
      y += group.height + gap * 2
      return { stations, services: rows, range: `${group.index + 1}–${group.index + group.stations.length}/${route.stations.length}`, rangeBox: { x: area.x, y: top, width: labelWidth, height: group.headerHeight } }
    })
    return { routeId: route.id, color: routeColor(route), fontSize, radius, lineHeight, legend, blocks }
  }
  throw Error(SPACE_ERROR)
}

function passMark(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, radius: number, color: string) {
  ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath()
  ctx.moveTo(point.x - radius, point.y - radius); ctx.lineTo(point.x + radius, point.y + radius)
  ctx.moveTo(point.x - radius, point.y + radius); ctx.lineTo(point.x + radius, point.y - radius)
  ctx.stroke()
}

/** SVG scene와 canvas가 같은 primitive를 사용한다. 공통 카드·출처·글꼴 내장은 기존 경로에 맡긴다. */
export function drawServicePatternCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: ServicePatternLayout) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION })
  const colors = CARD_THEME[theme], { fontSize, radius, lineHeight, legend } = diagram
  const text = (value: string, box: Rect, weight: 500 | 700, color: string = colors.text, centered = false) => {
    ctx.font = `${weight} ${fontSize}px ${CARD_FONTS.body}`; ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
    const position = textBoxPosition(ctx, value, box, fontSize, { horizontal: centered ? 'center' : 'left' })
    ctx.fillText(value, position.x, position.y)
  }
  ctx.save(); ctx.beginPath(); ctx.roundRect(card.map.x, card.map.y, card.map.width, card.map.height, card.radius); ctx.clip()
  for (const block of diagram.blocks) {
    text(block.range, block.rangeBox, 500, colors.muted)
    for (const station of block.stations) station.lines.forEach((line, i) => text(line, { ...station.label, y: station.label.y + i * lineHeight, height: lineHeight }, station.weight, colors.text, true))
    for (const service of block.services) {
      const color = service.kind === 'express' ? colors.text : diagram.color
      const labels = [...service.labelLines, ...(service.kindLabel ? [service.kindLabel] : [])]
      const labelY = service.labelBox.y + (service.labelBox.height - labels.length * lineHeight) / 2
      labels.forEach((line, i) => text(line, { ...service.labelBox, y: labelY + i * lineHeight, height: lineHeight }, i < service.labelLines.length ? 700 : 500))
      ctx.setLineDash(service.kind === 'express' ? [8, 4] : []); ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(service.stops[0].x, service.y); ctx.lineTo(service.stops.at(-1)!.x, service.y)
      ctx.strokeStyle = schematicRouteCasing(theme); ctx.lineWidth = 5.5; ctx.stroke()
      ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.stroke(); ctx.setLineDash([])
      for (const stop of service.stops) {
        if (stop.stops) drawSchematicStation(ctx, stop, radius, color, false)
        else { ctx.fillStyle = colors.mapFallback; ctx.fillRect(stop.x - radius - 2, stop.y - radius - 2, radius * 2 + 4, radius * 2 + 4); passMark(ctx, stop, radius * .7, colors.text) }
      }
    }
  }
  const y = legend.y + legend.height / 2, iconX = legend.x + radius + 1, itemWidth = fontSize * 5
  drawSchematicStation(ctx, { x: iconX, y }, radius, diagram.color, false)
  text('정차', { x: iconX + radius + 8, y: legend.y, width: itemWidth - radius * 2 - 8, height: legend.height }, 500, colors.muted)
  passMark(ctx, { x: iconX + itemWidth, y }, radius * .7, colors.text)
  text('통과', { x: iconX + itemWidth + radius + 8, y: legend.y, width: itemWidth - radius * 2 - 8, height: legend.height }, 500, colors.muted)
  ctx.restore()
}
