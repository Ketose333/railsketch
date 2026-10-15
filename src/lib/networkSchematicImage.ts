import type { NetworkSchematicLayout } from './networkSchematic'
import type { Theme } from './theme'

  drawRouteCard(ctx, card, info, theme, null, { attribution: SCHEMATIC_ATTRIBUTION, legend })
  drawSchematicLegend(ctx, diagram.legend, theme, fontSize, colors.muted)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(card.map.x, card.map.y, card.map.width, card.map.height, card.radius)
  ctx.clip()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
    ctx.strokeStyle = schematicRouteCasing(theme)
    ctx.stroke()
  }
    ctx.stroke()
  }
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  }
  ctx.restore()
}
