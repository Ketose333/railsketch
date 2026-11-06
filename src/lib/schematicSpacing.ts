import type { Rect } from './routeImage'
import type { SchematicLayout } from './schematicLayout'

/** Shared spacing for single-route and network diagrams, independent of card size. */
export function schematicSpacing(fontSize: number): { gap: number; inset: number; legendHeight: number; labelHeight: number } {
  const gap = Math.max(8, Math.round(fontSize * .6))
  return { gap, inset: gap * 2, legendHeight: Math.ceil(fontSize * 1.6), labelHeight: Math.ceil(fontSize * 1.4) }
}

/** Outer painted extent: ordinary stops add a route-colour ring (plus a low-contrast outline), interchanges a black ring. */
export function singleStationExtent(radius: number, linked: boolean): number {
  return radius + (linked ? Math.max(3, radius * .42) : Math.max(1.5, radius * .47) + 1) / 2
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

/** Bounds of painted artwork, excluding the separate symbol legend. Rounded corners stay inside their vertices' box. */
export function singleSchematicArtworkBounds(diagram: SchematicLayout): Rect {
  const { stops, radius, transferRadius, lineWidth, markWidth, expressWidth, expressRadius } = diagram
  return union([
    lineBox(diagram.path, lineWidth),
    ...diagram.terminals.map(terminal => circleBox(terminal, terminal.radius + 1)),
    ...diagram.express.flatMap(line => [lineBox([...line.entry ?? [], ...line.vertices, ...line.exit ?? []], expressWidth), ...line.stops.map(stop => circleBox(stop, expressRadius + expressWidth)), ...line.labels.map(label => label.box)]),
    ...stops.flatMap(stop => [
      circleBox(stop, singleStationExtent(stop.linked ? transferRadius : radius, stop.linked)), stop.label,
      ...stop.marks.flatMap(mark => [circleBox(mark.from, markWidth / 2), circleBox(mark.to, markWidth / 2)]),
      ...stop.markLabels.map(text => text.box),
    ]),
  ])
}

function centerDelta(bounds: Rect, content: Rect): { x: number; y: number } {
  if (bounds.width > content.width + 1e-7 || bounds.height > content.height + 1e-7) throw Error('노선도 여백을 확보할 수 없습니다. 더 큰 이미지 크기를 선택해 주세요.')
  return { x: content.x + (content.width - bounds.width) / 2 - bounds.x, y: content.y + (content.height - bounds.height) / 2 - bounds.y }
}
const shifted = (box: Rect, delta: { x: number; y: number }): Rect => ({ ...box, x: box.x + delta.x, y: box.y + delta.y })

/** Translate every painted item together. Font sizes, widths and all internal geometry stay fixed. */
export function centerSingleSchematic(diagram: SchematicLayout, content: Rect): SchematicLayout {
  const delta = centerDelta(singleSchematicArtworkBounds(diagram), content)
  const move = <T extends { x: number; y: number }>(point: T): T => ({ ...point, x: point.x + delta.x, y: point.y + delta.y })
  return { ...diagram,
    stops: diagram.stops.map(stop => ({ ...move(stop), label: shifted(stop.label, delta), marks: stop.marks.map(mark => ({ ...mark, from: move(mark.from), to: move(mark.to) })), markLabels: stop.markLabels.map(text => ({ ...text, box: shifted(text.box, delta) })) })),
    path: diagram.path.map(move), terminals: diagram.terminals.map(move),
    express: diagram.express.map(line => ({ ...line, vertices: line.vertices.map(move), ...(line.entry && { entry: line.entry.map(move) }), ...(line.exit && { exit: line.exit.map(move) }), stops: line.stops.map(move), labels: line.labels.map(label => ({ ...label, box: shifted(label.box, delta) })) })),
  }
}
