import type { NetworkSchematicLayout } from './networkSchematic'
import type { Rect } from './routeImage'
import type { SchematicLayout } from './schematicLayout'

/** Shared spacing for single-route and network diagrams, independent of card size. */
export function schematicSpacing(fontSize: number): { gap: number; inset: number; legendHeight: number; labelHeight: number } {
  const gap = Math.max(8, Math.round(fontSize * .6))
  return { gap, inset: gap * 2, legendHeight: Math.ceil(fontSize * 1.6), labelHeight: Math.ceil(fontSize * 1.4) }
}

/** Outer painted extent, including the station's dark outline. */
export function singleStationExtent(radius: number, linked: boolean): number {
  const stroke = Math.max(1.5, radius * .24) + (linked ? Math.max(2, radius * .35) : 1)
  return radius + stroke / 2
}
export function networkStationExtent(radius: number, linked: boolean, shared: boolean): number {
  const outline = radius + (linked ? Math.max(3, radius * .45) : Math.max(2, radius * .4)) / 2
  return shared ? Math.max(outline, radius + Math.max(2, radius * .2) + Math.max(2, radius * .3) / 2) : outline
}

const padded = (box: Rect, x: number, y = x): Rect => ({ x: box.x - x, y: box.y - y, width: box.width + x * 2, height: box.height + y * 2 })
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

/** Bounds of painted artwork, excluding the separate symbol legend. */
export function singleSchematicArtworkBounds(diagram: SchematicLayout): Rect {
  const { stops, radius, transferRadius, lineWidth, turns } = diagram
  const points = stops.flatMap((stop, index) => {
    if (!index || stop.y === stops[index - 1].y || !turns) return [{ x: stop.x, y: stop.y }]
    const previous = stops[index - 1], right = Math.floor((index - 1) / diagram.columns) % 2 === 0
    const x = right ? turns.right : turns.left
    return [{ x, y: previous.y }, { x, y: stop.y }, { x: stop.x, y: stop.y }]
  })
  return union([lineBox(points, lineWidth), ...stops.flatMap(stop => {
    const linked = !!stop.station.connectsToStationId || !!stop.station.interchangeId
    return [circleBox(stop, singleStationExtent(linked ? transferRadius : radius, linked)), stop.label, ...stop.badges.map(badge => padded(badge.box, 1))]
  })])
}
export function networkSchematicArtworkBounds(diagram: NetworkSchematicLayout): Rect {
  return union([...diagram.edges.map(edge => lineBox(edge.points, edge.lineWidth)), ...diagram.nodes.flatMap(node => {
    const shared = node.routeIds.length > 1, linked = shared || node.stations.some(station => station.connectsToStationId)
    return [circleBox(node, networkStationExtent(linked ? diagram.radius : diagram.normalRadius, linked, shared)), padded(node.label, 3, 2), ...node.badges.map(badge => padded(badge.box, 1))]
  })])
}

function centerDelta(bounds: Rect, content: Rect): { x: number; y: number } {
  if (bounds.width > content.width + 1e-7 || bounds.height > content.height + 1e-7) throw Error('노선도 여백을 확보할 수 없습니다. 더 큰 이미지 크기를 선택해 주세요.')
  return { x: content.x + (content.width - bounds.width) / 2 - bounds.x, y: content.y + (content.height - bounds.height) / 2 - bounds.y }
}
const shifted = (box: Rect, delta: { x: number; y: number }): Rect => ({ ...box, x: box.x + delta.x, y: box.y + delta.y })

/** Translate every painted item together. Font sizes, widths and all internal geometry stay fixed. */
export function centerSingleSchematic(diagram: SchematicLayout, content: Rect): SchematicLayout {
  const delta = centerDelta(singleSchematicArtworkBounds(diagram), content)
  return { ...diagram, stops: diagram.stops.map(stop => ({ ...stop, x: stop.x + delta.x, y: stop.y + delta.y, label: shifted(stop.label, delta), badges: stop.badges.map(badge => ({ ...badge, box: shifted(badge.box, delta) })) })), ...(diagram.turns && { turns: { left: diagram.turns.left + delta.x, right: diagram.turns.right + delta.x } }) }
}
export function centerNetworkSchematic(diagram: NetworkSchematicLayout, content: Rect): NetworkSchematicLayout {
  const delta = centerDelta(networkSchematicArtworkBounds(diagram), content)
  return { ...diagram,
    nodes: diagram.nodes.map(node => ({ ...node, x: node.x + delta.x, y: node.y + delta.y, cell: shifted(node.cell, delta), label: shifted(node.label, delta), badges: node.badges.map(badge => ({ ...badge, box: shifted(badge.box, delta) })) })),
    edges: diagram.edges.map(edge => ({ ...edge, points: edge.points.map(point => ({ x: point.x + delta.x, y: point.y + delta.y })) })),
  }
}
