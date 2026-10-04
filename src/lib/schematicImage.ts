import type { Theme } from './theme'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout } from './routeImage'
import type { SchematicLayout } from './schematicLayout'
import { contrastTextColor } from './colorContrast'

export const SCHEMATIC_ATTRIBUTION = '환승 정보: 기준망 자료 · © OpenStreetMap contributors'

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
  const { stops, radius, fontSize, badgeSize } = diagram
  ctx.strokeStyle = info.color
  ctx.lineWidth = Math.max(3.5, fontSize * .23)
  ctx.lineJoin = 'round'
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
  ctx.stroke()
  const colors = CARD_THEME[theme]
  for (const stop of stops) {
    ctx.beginPath()
    ctx.arc(stop.x, stop.y, radius, 0, Math.PI * 2)
    ctx.fillStyle = colors.mapFallback
    ctx.fill()
    // 연결역의 검은 외곽을 보존하고, 모든 정차역에 노선색 링을 남긴다.
    const strokeWidth = Math.max(1.5, radius * .24)
    ctx.lineWidth = strokeWidth + (stop.station.connectsToStationId ? Math.max(2, radius * .35) : 1)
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
