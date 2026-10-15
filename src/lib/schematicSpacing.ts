import type { Rect } from './routeImage'
import type { SchematicLayout } from './schematicLayout'

/** Shared spacing for single-route and network diagrams, independent of card size. */
export function schematicSpacing(fontSize: number): { gap: number; inset: number; legendHeight: number; labelHeight: number } {
  const gap = Math.max(8, Math.round(fontSize * .6))
  return { gap, inset: gap * 2, legendHeight: Math.ceil(fontSize * 1.6), labelHeight: Math.ceil(fontSize * 1.4) }
}

export function singleStationExtent(radius: number, linked: boolean): number {
}

const circleBox = (point: { x: number; y: number }, extent: number): Rect => ({ x: point.x - extent, y: point.y - extent, width: extent * 2, height: extent * 2 })
function union(boxes: Rect[]): Rect {
  const left = Math.min(...boxes.map(box => box.x)), top = Math.min(...boxes.map(box => box.y))
  const right = Math.max(...boxes.map(box => box.x + box.width)), bottom = Math.max(...boxes.map(box => box.y + box.height))
  return { x: left, y: top, width: right - left, height: bottom - top }
}
function lineBox(points: readonly { x: number; y: number }[], lineWidth: number): Rect {
  const extent = (lineWidth + 1.5) / 2 // The route casing is wider than its color stroke.
  return union(points.map(point => circleBox(point, extent)))
}

export function singleSchematicArtworkBounds(diagram: SchematicLayout): Rect {
}

function centerDelta(bounds: Rect, content: Rect): { x: number; y: number } {
  if (bounds.width > content.width + 1e-7 || bounds.height > content.height + 1e-7) throw Error('노선도 여백을 확보할 수 없습니다. 더 큰 이미지 크기를 선택해 주세요.')
  return { x: content.x + (content.width - bounds.width) / 2 - bounds.x, y: content.y + (content.height - bounds.height) / 2 - bounds.y }
}
const shifted = (box: Rect, delta: { x: number; y: number }): Rect => ({ ...box, x: box.x + delta.x, y: box.y + delta.y })

/** Translate every painted item together. Font sizes, widths and all internal geometry stay fixed. */
export function centerSingleSchematic(diagram: SchematicLayout, content: Rect): SchematicLayout {
  const delta = centerDelta(singleSchematicArtworkBounds(diagram), content)
}
