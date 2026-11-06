import type { Theme } from './theme'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout } from './routeImage'
import type { SchematicLayout } from './schematicLayout'
import { contrastRatio } from './colorContrast'
import { textBoxPosition } from './textLayout'
import { drawExpressStop, drawSchematicLegend, drawSchematicStation, drawStationLabel, drawTerminalBadge, drawTransferMarkLabels, drawTransferMarks, schematicExpressColor, schematicRouteCasing, SCHEMATIC_ATTRIBUTION, traceRoundedPath } from './diagramDraw'

/** 레퍼런스 노선도 양식: 급행선 → 본선 → 종점 배지 → 환승 막대 → 역 기호 → 급행 정차 → 글자 순으로 겹친다. */
export function drawSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: SchematicLayout) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION })
  const { stops, radius, transferRadius, lineWidth, fontSize, markWidth } = diagram, colors = CARD_THEME[theme]
  const faint = contrastRatio(info.color, colors.mapFallback) < 1.5
  drawSchematicLegend(ctx, diagram.legend, theme, fontSize, info.color, diagram.express.length > 0)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash([])
  for (const line of diagram.express) {
    traceRoundedPath(ctx, line.vertices, line.radii, line.entry, line.exit)
    ctx.strokeStyle = schematicExpressColor(theme, line.color)
    ctx.lineWidth = diagram.expressWidth
    ctx.stroke()
  }
  traceRoundedPath(ctx, diagram.path, diagram.path.map(() => diagram.corner))
  if (faint) {
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.lineWidth = lineWidth + 1.5
    ctx.stroke()
  }
  ctx.strokeStyle = info.color
  ctx.lineWidth = lineWidth
  ctx.stroke()
  for (const terminal of diagram.terminals) drawTerminalBadge(ctx, terminal, info.color, theme, faint)
  for (const stop of stops) drawTransferMarks(ctx, stop.marks, markWidth, theme)
  for (const stop of stops) drawSchematicStation(ctx, stop, stop.linked ? transferRadius : radius, info.color, stop.linked, theme)
  for (const line of diagram.express) for (const point of line.stops) drawExpressStop(ctx, point, diagram.expressRadius, diagram.expressWidth, schematicExpressColor(theme, line.color))
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const stop of stops) {
    drawStationLabel(ctx, stop.label, stop.labelLines, stop.linked, fontSize, theme)
    drawTransferMarkLabels(ctx, stop.markLabels, theme)
  }
  for (const line of diagram.express) for (const label of line.labels) {
    ctx.fillStyle = schematicExpressColor(theme, line.color)
    ctx.font = `700 ${label.size}px ${CARD_FONTS.body}`
    const placed = textBoxPosition(ctx, label.text, label.box, label.size, { horizontal: 'left' })
    ctx.fillText(label.text, placed.x, placed.y)
  }
}
