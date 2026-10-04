import type { Theme } from './theme'

export function drawSchematicCard(ctx: CanvasRenderingContext2D, card: CardLayout, info: CardInfo, theme: Theme, diagram: SchematicLayout) {
  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION })
  ctx.lineJoin = 'round'
  }
  ctx.stroke()
  }
}
