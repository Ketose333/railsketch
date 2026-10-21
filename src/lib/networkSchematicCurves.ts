import type { NetworkSchematicLayout } from './networkSchematic'
import { networkSegmentIntersectsRect, type NetworkEdge, type NetworkPoint } from './networkSchematicRouting'
import type { Rect } from './routeImage'
import { networkStationExtent } from './schematicSpacing'

export type NetworkCorner = { entry: NetworkPoint; control: NetworkPoint; exit: NetworkPoint }
const overlaps = (a: Rect, b: Rect, padding: number) => a.x <= b.x + b.width + padding && b.x <= a.x + a.width + padding && a.y <= b.y + b.height + padding && b.y <= a.y + a.height + padding

/** The quadratic stays inside this convex-hull box. Reject the entire box when a protected item is nearby. */
function clearCorner(box: Rect, edge: NetworkEdge, cornerIndex: number, diagram: NetworkSchematicLayout): boolean {
  const clearance = edge.lineWidth / 2 + .75
  for (const node of diagram.nodes) {
    const linked = node.routeIds.length > 1 || node.stations.some(station => station.connectsToStationId)
    const extent = networkStationExtent(linked ? diagram.radius : diagram.normalRadius, linked, node.routeIds.length > 1)
    const dx = Math.max(box.x - node.x, 0, node.x - box.x - box.width)
    const dy = Math.max(box.y - node.y, 0, node.y - box.y - box.height)
    if (Math.hypot(dx, dy) <= extent + clearance) return false
    if (overlaps(box, node.label, clearance + 3) || node.badges.some(badge => overlaps(box, badge.box, clearance + 1))) return false
  }
  for (const other of diagram.edges) for (let index = 1; index < other.points.length; index++) {
    if (other === edge && (index === cornerIndex || index === cornerIndex + 1)) continue
    if (networkSegmentIntersectsRect(other.points[index - 1], other.points[index], box, clearance + other.lineWidth / 2 + .75)) return false
  }
  return true
}

/** Round only free space; crowded lanes and station approaches keep their validated straight geometry. */
export function networkCorners(diagram: NetworkSchematicLayout): (NetworkCorner | null)[][] {
  const corners = diagram.edges.reduce((sum, edge) => sum + Math.max(0, edge.points.length - 2), 0)
  const segments = diagram.edges.reduce((sum, edge) => sum + edge.points.length - 1, 0)
  const bounded = corners * (diagram.nodes.length + segments) <= 200_000
  return diagram.edges.map(edge => edge.points.map((point, index): NetworkCorner | null => {
    if (!bounded || !index || index === edge.points.length - 1) return null
    const previous = edge.points[index - 1], next = edge.points[index + 1]
    const incoming = Math.hypot(point.x - previous.x, point.y - previous.y), outgoing = Math.hypot(next.x - point.x, next.y - point.y)
    if (incoming < 1e-7 || outgoing < 1e-7) return null
    const ux = (previous.x - point.x) / incoming, uy = (previous.y - point.y) / incoming
    const vx = (next.x - point.x) / outgoing, vy = (next.y - point.y) / outgoing
    if (Math.abs(ux * vy - uy * vx) < 1e-7) return null
    const cut = Math.min(diagram.fontSize * .9, incoming / 3, outgoing / 3)
    if (cut < edge.lineWidth) return null
    const entry = { x: point.x + ux * cut, y: point.y + uy * cut }, exit = { x: point.x + vx * cut, y: point.y + vy * cut }
    const x = Math.min(entry.x, point.x, exit.x), y = Math.min(entry.y, point.y, exit.y)
    const box = { x, y, width: Math.max(entry.x, point.x, exit.x) - x, height: Math.max(entry.y, point.y, exit.y) - y }
    return clearCorner(box, edge, index, diagram) ? { entry, control: point, exit } : null
  }))
}

export function traceNetworkEdge(ctx: CanvasRenderingContext2D, edge: NetworkEdge, corners: readonly (NetworkCorner | null)[]) {
  ctx.beginPath()
  ctx.moveTo(edge.points[0].x, edge.points[0].y)
  edge.points.slice(1).forEach((point, index) => {
    const corner = corners[index + 1]
    if (corner && typeof ctx.quadraticCurveTo === 'function') {
      ctx.lineTo(corner.entry.x, corner.entry.y)
      ctx.quadraticCurveTo(corner.control.x, corner.control.y, corner.exit.x, corner.exit.y)
    } else ctx.lineTo(point.x, point.y)
  })
}
