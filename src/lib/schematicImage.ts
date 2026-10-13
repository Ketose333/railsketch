import type { Theme } from './theme'

export function drawSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: SchematicLayout) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION })
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  }
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.lineWidth = lineWidth + 1.5
    ctx.stroke()
  ctx.strokeStyle = info.color
  ctx.lineWidth = lineWidth
  ctx.stroke()
  }
}
