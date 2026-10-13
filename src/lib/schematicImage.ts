import type { Theme } from './theme'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout, type Rect } from './routeImage'
import type { SchematicLayout } from './schematicLayout'
import { contrastTextColor } from './colorContrast'

export const SCHEMATIC_ATTRIBUTION = '환승 정보: 기준망 자료 · © OpenStreetMap contributors'
export const SCHEMATIC_LEGEND_TEXTS = ['일반역', '환승역', '거리 비례 아님']
export const schematicRouteCasing = (theme: Theme) => theme === 'dark' ? 'rgba(238, 241, 246, 0.45)' : 'rgba(17, 24, 39, 0.30)'

/** RailSketch의 일반역·명시 환승역 기호와 축척 안내. 공식 운영기관의 로고나 글꼴은 사용하지 않는다. */
export function drawSchematicLegend(ctx: CanvasRenderingContext2D, area: Rect, theme: Theme, fontSize: number, color: string) {
  const colors = CARD_THEME[theme], size = Math.max(12, Math.round(fontSize * .8))
  const normalRadius = Math.max(3.5, size * .23), transferRadius = Math.max(6, size * .4)
  ctx.font = `600 ${size}px ${CARD_FONTS.body}`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const note = SCHEMATIC_LEGEND_TEXTS[2]
  const symbolsWidth = SCHEMATIC_LEGEND_TEXTS.slice(0, 2).reduce((width, text) => width + transferRadius * 2 + size * .6 + ctx.measureText(text).width + size * 2, size)
  const oneRow = symbolsWidth + ctx.measureText(note).width + size < area.width
  const y = oneRow ? area.y + area.height / 2 : area.y + size
  let x = area.x + size
  for (const item of [{ text: '일반역', radius: normalRadius, stroke: color }, { text: '환승역', radius: transferRadius, stroke: colors.text }]) {
    ctx.beginPath()
    ctx.arc(x + transferRadius, y, item.radius, 0, Math.PI * 2)
    ctx.fillStyle = colors.mapFallback
    ctx.fill()
    ctx.strokeStyle = colors.text
    ctx.lineWidth = 3.5
    ctx.stroke()
    ctx.strokeStyle = item.stroke
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = colors.muted
    ctx.fillText(item.text, x + transferRadius * 2 + size * .6, y)
    x += transferRadius * 2 + size * .6 + ctx.measureText(item.text).width + size * 2
  }
  ctx.textAlign = 'right'
  ctx.fillText(note, area.x + area.width - size, oneRow ? y : area.y + area.height - size * .7)
  ctx.textAlign = 'left'
}

/** 글자의 실제 잉크 영역을 배지 중심에 둔다. 실측 값이 없는 캔버스는 전진 폭과 글꼴 크기를 쓴다. */
export function badgeTextPosition(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, centerX: number, centerY: number, fontSize: number) {
  const metrics = ctx.measureText(text)
  const horizontal = Number.isFinite(metrics.actualBoundingBoxLeft) && Number.isFinite(metrics.actualBoundingBoxRight)
  const vertical = Number.isFinite(metrics.actualBoundingBoxAscent) && Number.isFinite(metrics.actualBoundingBoxDescent)
  return {
    x: centerX + (horizontal ? (metrics.actualBoundingBoxLeft - metrics.actualBoundingBoxRight) / 2 : -metrics.width / 2),
    y: centerY + (vertical ? (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2 : fontSize * .35),
  }
}

/** 라벨과 배지는 예약한 칸 안에 전부 그린다. 행 연결은 바깥 여백을 돌아 라벨을 가리지 않는다. */
export function drawSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: SchematicLayout) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION })
  const { stops, radius, transferRadius, lineWidth, fontSize, badgeSize } = diagram
  drawSchematicLegend(ctx, diagram.legend, theme, fontSize, info.color)
  ctx.strokeStyle = info.color
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(stops[0].x, stops[0].y)
  for (let i = 1; i < stops.length; i++) {
    const stop = stops[i], previous = stops[i - 1]
    if (stop.y !== previous.y) {
      const right = Math.floor((i - 1) / diagram.columns) % 2 === 0
      const edge = right ? card.map.x + card.map.width - fontSize * .3 : card.map.x + fontSize * .3
      const direction = right ? 1 : -1
      const corner = Math.min(fontSize, Math.abs(edge - previous.x) / 2, (stop.y - previous.y) / 2)
      ctx.lineTo(edge - direction * corner, previous.y)
      ctx.quadraticCurveTo(edge, previous.y, edge, previous.y + corner)
      ctx.lineTo(edge, stop.y - corner)
      ctx.quadraticCurveTo(edge, stop.y, edge - direction * corner, stop.y)
    }
    ctx.lineTo(stop.x, stop.y)
  }
  ctx.strokeStyle = schematicRouteCasing(theme)
  ctx.lineWidth = lineWidth + 1.5
  ctx.stroke()
  ctx.strokeStyle = info.color
  ctx.lineWidth = lineWidth
  ctx.stroke()
  const colors = CARD_THEME[theme]
  for (const stop of stops) {
    const linked = !!stop.station.connectsToStationId || !!stop.station.interchangeId
    const symbolRadius = linked ? transferRadius : radius
    ctx.beginPath()
    ctx.arc(stop.x, stop.y, symbolRadius, 0, Math.PI * 2)
    ctx.fillStyle = colors.mapFallback
    ctx.fill()
    // 연결역의 검은 외곽을 보존하고, 모든 정차역에 노선색 링을 남긴다.
    const strokeWidth = Math.max(1.5, symbolRadius * .24)
    ctx.lineWidth = strokeWidth + (linked ? Math.max(2, symbolRadius * .35) : 1)
    ctx.strokeStyle = colors.text
    ctx.stroke()
    ctx.lineWidth = strokeWidth
    ctx.strokeStyle = info.color
    ctx.stroke()
    ctx.fillStyle = colors.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.font = `700 ${fontSize}px ${CARD_FONTS.body}`
    ctx.fillText(stop.station.name.trim() || '이름 없는 역', stop.label.x, stop.label.y)
    for (const badge of stop.badges) {
      const { box } = badge
      ctx.save()
      ctx.setLineDash(badge.dashed ? [4, 3] : [])
      ctx.fillStyle = badge.filled ? badge.color : colors.mapFallback
      ctx.strokeStyle = badge.color
      ctx.lineWidth = 2
      ctx.beginPath()
      if (badge.shape === 'circle') ctx.arc(box.x + box.width / 2, box.y + box.height / 2, box.width / 2, 0, Math.PI * 2)
      else ctx.roundRect(box.x, box.y, box.width, box.height, box.height / 2)
      ctx.fill()
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = badge.filled ? contrastTextColor(badge.color) : colors.text
      ctx.font = `700 ${badgeSize}px ${CARD_FONTS.body}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      badge.lines.forEach((text, index) => {
        const centerY = box.y + box.height / 2 + (index - (badge.lines.length - 1) / 2) * badge.lineHeight
        const position = badgeTextPosition(ctx, text, box.x + box.width / 2, centerY, badgeSize)
        ctx.fillText(text, position.x, position.y)
      })
      ctx.restore()
    }
  }
}
