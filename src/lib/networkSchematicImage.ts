import { contrastRatio } from './colorContrast'
import type { NetworkSchematicLayout } from './networkSchematic'
import { CARD_THEME, drawRouteCard, type CardInfo, type CardLayout, type PlacedLegend } from './routeImage'
import { drawSchematicLegend, drawSchematicStation, drawStationLabel, drawTerminalBadge, drawTransferMarkLabels, drawTransferMarks, schematicRouteCasing, SCHEMATIC_ATTRIBUTION, SCHEMATIC_MUTED } from './diagramDraw'
import type { Point } from './diagramGrammar'
import type { Theme } from './theme'

/** 0/45/90° 꺾은선의 모서리를 접선 길이 corner 의 2차 곡선으로 둥글게 잇는다. 곧게 이어지는 점은 그대로 지난다. */
export function traceNetworkLine(ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'quadraticCurveTo'>, points: readonly Point[], corner: number) {
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length - 1; i++) {
    const previous = points[i - 1], vertex = points[i], next = points[i + 1]
    const before = Math.hypot(vertex.x - previous.x, vertex.y - previous.y), after = Math.hypot(next.x - vertex.x, next.y - vertex.y)
    const a = { x: (vertex.x - previous.x) / (before || 1), y: (vertex.y - previous.y) / (before || 1) }, b = { x: (next.x - vertex.x) / (after || 1), y: (next.y - vertex.y) / (after || 1) }
    const turn = Math.abs(a.x * b.y - a.y * b.x)
    const t = turn < 1e-6 ? 0 : Math.max(0, Math.min(corner, before / 2, after / 2))
    if (!t) { ctx.lineTo(vertex.x, vertex.y); continue }
    ctx.lineTo(vertex.x - a.x * t, vertex.y - a.y * t)
    ctx.quadraticCurveTo(vertex.x, vertex.y, vertex.x + b.x * t, vertex.y + b.y * t)
  }
  const last = points[points.length - 1]
  ctx.lineTo(last.x, last.y)
}

/**
 * 단일 노선도와 같은 겹침 순서: 노선(평행선) → 종점 배지 → 환승 막대 → 역 기호 → 역명·환승 노선명.
 * highlightRouteId 가 있으면(#93 노선 강조) 배치는 그대로 두고 다른 노선·역·역명을 회색으로 낮춰 먼저 그리며,
 * 기존 노선 환승 막대와 노선명은 강조 노선의 역에만 둔다.
 */
export function drawNetworkSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: NetworkSchematicLayout, legend: PlacedLegend[], highlightRouteId: string | null = null) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION, legend })
  const colors = CARD_THEME[theme], { fontSize, lineWidth, markWidth, corner } = diagram
  const muted = SCHEMATIC_MUTED[theme]
  const lit = (routeId: string) => !highlightRouteId || routeId === highlightRouteId
  const litNode = (node: NetworkSchematicLayout['nodes'][number]) => !highlightRouteId || node.routeIds.includes(highlightRouteId)
  // 회색 노선을 먼저, 강조 노선을 위에 그린다.
  const lines = [...diagram.lines].sort((a, b) => Number(lit(a.routeId)) - Number(lit(b.routeId))).map(line => lit(line.routeId) ? line : { ...line, color: muted.line })
  const terminals = [...diagram.terminals].sort((a, b) => Number(lit(a.routeId)) - Number(lit(b.routeId))).map(terminal => lit(terminal.routeId) ? terminal : { ...terminal, color: muted.line })
  const nodes = [...diagram.nodes].sort((a, b) => Number(litNode(a)) - Number(litNode(b)))
  drawSchematicLegend(ctx, diagram.legend, theme, fontSize, colors.muted)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(card.map.x, card.map.y, card.map.width, card.map.height, card.radius)
  ctx.clip()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.setLineDash([])
  // 배경과 구분이 어려운 노선색만 얇은 외곽으로 보호한다.
  const faint = (color: string) => contrastRatio(color, colors.mapFallback) < 1.5
  for (const line of lines) if (faint(line.color)) {
    traceNetworkLine(ctx, line.points, corner)
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.lineWidth = lineWidth + 1.5
    ctx.stroke()
  }
  for (const line of lines) {
    traceNetworkLine(ctx, line.points, corner)
    ctx.strokeStyle = line.color
    ctx.lineWidth = lineWidth
    ctx.stroke()
  }
  for (const terminal of terminals) drawTerminalBadge(ctx, terminal, terminal.color, theme, faint(terminal.color))
  for (const node of nodes) if (litNode(node)) drawTransferMarks(ctx, node.marks, markWidth, theme)
  for (const node of nodes) litNode(node) ? drawSchematicStation(ctx, node, node.symbolRadius, node.color, node.linked, theme) : drawSchematicStation(ctx, node, node.symbolRadius, muted.line, false, theme)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  for (const node of nodes) {
    if (!litNode(node)) { drawStationLabel(ctx, node.label, node.labelLines, false, fontSize, theme, node.labelAlign, muted.label); continue }
    drawStationLabel(ctx, node.label, node.labelLines, node.linked, fontSize, theme, node.labelAlign)
    drawTransferMarkLabels(ctx, node.markLabels, theme)
  }
  ctx.restore()
}
