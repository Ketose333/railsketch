import { contrastTextColor } from './colorContrast'
import type { NetworkSchematicLayout } from './networkSchematic'
import { CARD_FONTS, CARD_THEME, drawRouteCard, type CardInfo, type CardLayout, type PlacedLegend } from './routeImage'
import { badgeTextPosition, drawSchematicLegend, schematicRouteCasing, SCHEMATIC_ATTRIBUTION } from './schematicImage'
import type { Theme } from './theme'
import { stationTextPosition } from './textLayout'

/** 하나의 공유 환승 노드에 모든 소속 경로를 연결한다. 겹치는 선은 나란히 그리며 교차점에 역을 만들지 않는다. */
export function drawNetworkSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: NetworkSchematicLayout, legend: PlacedLegend[]) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION, legend })
  const colors = CARD_THEME[theme], { nodes, paths, edges, fontSize, badgeSize, radius, normalRadius } = diagram
  drawSchematicLegend(ctx, diagram.legend, theme, fontSize, colors.muted)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(card.map.x, card.map.y, card.map.width, card.map.height, card.radius)
  ctx.clip()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // 사용자가 고른 밝거나 어두운 색을 그대로 남기고 얇은 외곽만 보호한다.
  for (const edge of edges) {
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.lineWidth = edge.lineWidth + 1.5
    ctx.beginPath()
    ctx.moveTo(edge.points[0].x, edge.points[0].y)
    edge.points.slice(1).forEach(point => ctx.lineTo(point.x, point.y))
    ctx.stroke()
  }
  for (const edge of edges) {
    ctx.strokeStyle = edge.color
    ctx.lineWidth = edge.lineWidth
    ctx.beginPath()
    ctx.moveTo(edge.points[0].x, edge.points[0].y)
    edge.points.slice(1).forEach(point => ctx.lineTo(point.x, point.y))
    ctx.stroke()
  }
  for (const node of nodes) {
    const linked = node.routeIds.length > 1 || node.stations.some(station => station.connectsToStationId)
    const symbolRadius = linked ? radius : normalRadius
    ctx.beginPath()
    ctx.arc(node.x, node.y, symbolRadius, 0, Math.PI * 2)
    ctx.fillStyle = colors.mapFallback
    ctx.fill()
    ctx.lineWidth = linked ? Math.max(3, symbolRadius * .45) : Math.max(2, symbolRadius * .4)
    ctx.strokeStyle = colors.text
    ctx.stroke()
    ctx.lineWidth = Math.max(1.2, symbolRadius * .2)
    ctx.strokeStyle = paths.find(path => path.id === node.routeIds[0])!.color
    ctx.stroke()
    if (node.routeIds.length > 1) {
      node.routeIds.forEach((id, index) => {
        ctx.beginPath()
        ctx.arc(node.x, node.y, radius + Math.max(2, radius * .2), index / node.routeIds.length * Math.PI * 2, (index + 1) / node.routeIds.length * Math.PI * 2)
        ctx.strokeStyle = paths.find(path => path.id === id)!.color
        ctx.lineWidth = Math.max(2, radius * .3)
        ctx.stroke()
      })
    }
    ctx.fillStyle = colors.mapFallback
    ctx.fillRect(node.label.x - 3, node.label.y - 2, node.label.width + 6, node.label.height + 4)
    ctx.fillStyle = colors.text
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = `700 ${fontSize}px ${CARD_FONTS.body}`
    const position = stationTextPosition(ctx, node.name, node.label, node, fontSize)
    ctx.fillText(node.name, position.x, position.y)
    for (const badge of node.badges) {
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
      ctx.textBaseline = 'alphabetic'
      badge.lines.forEach((text, index) => {
        const centerY = box.y + box.height / 2 + (index - (badge.lines.length - 1) / 2) * badge.lineHeight
        const position = badgeTextPosition(ctx, text, box.x + box.width / 2, centerY, badgeSize)
        ctx.fillText(text, position.x, position.y)
      })
      ctx.restore()
    }
  }
  ctx.restore()
}
