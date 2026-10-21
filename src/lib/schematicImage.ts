import type { Theme } from './theme'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout, type Rect } from './routeImage'
import type { SchematicLayout } from './schematicLayout'
import { contrastRatio, contrastTextColor } from './colorContrast'
import { stationTextPosition, textBoxPosition } from './textLayout'
import { schematicSpacing } from './schematicSpacing'

export const SCHEMATIC_ATTRIBUTION = '© OpenStreetMap contributors'
export const SCHEMATIC_LEGEND_TEXTS = ['일반역', '환승역']
export const schematicRouteCasing = (theme: Theme) => theme === 'dark' ? 'rgba(238, 241, 246, 0.45)' : 'rgba(17, 24, 39, 0.30)'

/** 일반역은 노선색 한 겹, 환승역은 검은 외곽으로 구분한다. 흰 노선의 소실만 얇은 보호선으로 막는다. */
export function drawSchematicStation(ctx: CanvasRenderingContext2D, point: { x: number; y: number }, radius: number, color: string, linked: boolean) {
  const stroke = Math.max(1.5, radius * .24)
  ctx.beginPath()
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  if (linked || contrastRatio(color, '#ffffff') < 1.5) {
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = linked ? Math.max(3, radius * .45) : stroke + .5
    ctx.stroke()
  }
  ctx.strokeStyle = color
  ctx.lineWidth = stroke
  ctx.stroke()
}

/** RailSketch의 일반역·명시 환승역 기호. */
export function drawSchematicLegend(ctx: CanvasRenderingContext2D, area: Rect, theme: Theme, fontSize: number, color: string) {
  const colors = CARD_THEME[theme], size = Math.max(12, Math.round(fontSize * .8)), { gap } = schematicSpacing(fontSize)
  const normalRadius = Math.max(3.5, size * .23), transferRadius = Math.max(6, size * .4)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  const y = area.y + area.height / 2
  let x = area.x
  for (const item of [{ text: '일반역', radius: normalRadius, linked: false }, { text: '환승역', radius: transferRadius, linked: true }]) {
    drawSchematicStation(ctx, { x: x + transferRadius, y }, item.radius, color, item.linked)
    ctx.font = `${item.linked ? 700 : 500} ${size}px ${CARD_FONTS.body}`
    ctx.fillStyle = colors.muted
    const width = ctx.measureText(item.text).width
    const position = textBoxPosition(ctx, item.text, { x: x + transferRadius * 2 + gap, y: area.y, width, height: area.height }, size)
    ctx.fillText(item.text, position.x, position.y)
    x += transferRadius * 2 + gap + width + gap * 2
  }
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
      const edge = right ? (diagram.turns?.right ?? card.map.x + card.map.width - fontSize * .3) : (diagram.turns?.left ?? card.map.x + fontSize * .3)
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
    drawSchematicStation(ctx, stop, symbolRadius, info.color, linked)
    ctx.fillStyle = colors.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = `${linked ? 700 : 500} ${fontSize}px ${CARD_FONTS.body}`
    const name = stop.station.name.trim() || '이름 없는 역', position = stationTextPosition(ctx, name, stop.label, stop, fontSize)
    ctx.fillText(name, position.x, position.y)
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
