import type { NetworkStop, NetworkTopology } from './networkSchematic'
import type { NetworkPoint, NetworkRoutingGrid } from './networkSchematicRouting'
import type { Rect } from './routeImage'

type Section = { ids: string[] }
type SectionPositions = { positions: Pick<NetworkStop, 'x' | 'y' | 'cell'>[]; grid: NetworkRoutingGrid }
const EPSILON = 1e-7
const distance = (a: NetworkPoint, b: NetworkPoint) => Math.hypot(b.x - a.x, b.y - a.y)
function segmentDistance(point: NetworkPoint, a: NetworkPoint, b: NetworkPoint): number {
  const dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / length)) : 0
  return Math.hypot(point.x - a.x - dx * t, point.y - a.y - dy * t)
}
function simplify(ids: string[], points: Map<string, NetworkPoint>, tolerance: number): number[] {
  const result = new Set([0, ids.length - 1]), pending = [[0, ids.length - 1]]
  while (pending.length) {
    const [first, last] = pending.pop()!
    let farthest = -1, deviation = tolerance
    for (let index = first + 1; index < last; index++) {
      const value = segmentDistance(points.get(ids[index])!, points.get(ids[first])!, points.get(ids[last])!)
      if (value > deviation) { deviation = value; farthest = index }
    }
    if (farthest < 0) continue
    result.add(farthest); pending.push([first, farthest], [farthest, last])
  }
  return [...result].sort((a, b) => a - b)
}
const bearing = (a: NetworkPoint, b: NetworkPoint) => Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4))
function majorTurn(a: NetworkPoint, b: NetworkPoint, c: NetworkPoint): boolean {
  const change = Math.abs(bearing(a, b) - bearing(b, c)) % 8
  return Math.min(change, 8 - change) >= 2
}
function atDistance(points: NetworkPoint[], amount: number): NetworkPoint {
  for (let index = 1; index < points.length; index++) {
    const length = distance(points[index - 1], points[index])
    if (amount <= length || index === points.length - 1) {
      const t = length ? Math.max(0, Math.min(1, amount / length)) : 0
      return { x: points[index - 1].x + (points[index].x - points[index - 1].x) * t, y: points[index - 1].y + (points[index].y - points[index - 1].y) * t }
    }
    amount -= length
  }
  return { ...points[0] }
}

/** One continuous octolinear run, with at most one bend between its anchors. */
function sectionPath(ids: string[], points: Map<string, NetworkPoint>): NetworkPoint[] {
  const a = points.get(ids[0])!, b = points.get(ids.at(-1)!)!, dx = b.x - a.x, dy = b.y - a.y, x = Math.abs(dx), y = Math.abs(dy)
  if (x < EPSILON || y < EPSILON || Math.abs(x - y) < EPSILON) return [a, b]
  const candidates = x >= y
    ? [[a, { x: a.x + Math.sign(dx) * (x - y), y: a.y }, b], [a, { x: a.x + Math.sign(dx) * y, y: b.y }, b]]
    : [[a, { x: a.x, y: a.y + Math.sign(dy) * (y - x) }, b], [a, { x: b.x, y: a.y + Math.sign(dy) * x }, b]]
  const cost = (candidate: NetworkPoint[]) => ids.slice(1, -1).reduce((sum, id) => sum + Math.min(...candidate.slice(1).map((end, index) => segmentDistance(points.get(id)!, candidate[index], end))), 0)
  return candidates.sort((first, second) => cost(first) - cost(second))[0]
}

/**
 * Keep the geographic arrangement of interchanges and substantial corners, then
 * space ordinary stops uniformly along each continuous section. This is only an
 * additional candidate: crowded/coincident sections still use the existing layout.
 */
export function sectionNetworkPositions(topology: NetworkTopology, area: Rect, padding: { x: number; y: number }, minStep: number, inset: number): SectionPositions | null {
  const { nodes, paths } = topology
  const latitude = nodes.reduce((sum, node) => sum + node.coordinate[1], 0) / nodes.length * Math.PI / 180
  const geographic = new Map(nodes.map(node => [node.id, { x: node.coordinate[0] * Math.cos(latitude), y: -node.coordinate[1] }]))
  const xs = [...geographic.values()].map(point => point.x), ys = [...geographic.values()].map(point => point.y)
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys), span = Math.max(width, height)
  if (span < 1e-10 || area.width <= padding.x * 2 || area.height <= padding.y * 2) return null
  const byId = new Map(nodes.map(node => [node.id, node])), sections: Section[] = []
  let useful = false
  for (const path of paths) {
    if (new Set(path.nodeIds).size !== path.nodeIds.length) return null
    const forced = path.nodeIds.map((id, index) => index === 0 || index === path.nodeIds.length - 1 || byId.get(id)!.routeIds.length > 1 ? index : -1).filter(index => index >= 0)
    if (path.nodeIds.filter(id => byId.get(id)!.routeIds.length > 1).length > 1) useful = true
    const corners = [...new Set(forced.slice(1).flatMap((last, index) => {
      const first = forced[index], ids = path.nodeIds.slice(first, last + 1), local = ids.map(id => geographic.get(id)!)
      const localSpan = Math.max(Math.max(...local.map(point => point.x)) - Math.min(...local.map(point => point.x)), Math.max(...local.map(point => point.y)) - Math.min(...local.map(point => point.y)))
      return simplify(ids, geographic, localSpan * .045).map(index => first + index)
    }))].sort((a, b) => a - b)
    if (corners.slice(1, -1).some((index, offset) => majorTurn(geographic.get(path.nodeIds[corners[offset]])!, geographic.get(path.nodeIds[index])!, geographic.get(path.nodeIds[corners[offset + 2]])!))) useful = true
    // A single sloping run should not acquire one new dogleg at every stop.
    const a = geographic.get(path.nodeIds[0])!, b = geographic.get(path.nodeIds.at(-1)!)!, ratio = Math.abs(b.x - a.x) / Math.max(1e-12, Math.abs(b.y - a.y))
    if (path.nodeIds.length > 2 && ratio >= 1 / 1.5 && ratio <= 1.5) useful = true
    const anchors = [...new Set([...forced, ...corners])].sort((a, b) => a - b)
    for (let index = 1; index < anchors.length; index++) sections.push({ ids: path.nodeIds.slice(anchors[index - 1], anchors[index] + 1) })
  }
  if (!useful) return null
  const availableX = area.width - padding.x * 2, availableY = area.height - padding.y * 2
  // Use one scale on both axes so that geographic 45-degree runs remain 45 degrees.
  const scale = Math.min(width ? availableX / width : Infinity, height ? availableY / height : Infinity)
  const left = area.x + (area.width - width * scale) / 2, top = area.y + (area.height - height * scale) / 2
  const west = Math.min(...xs), north = Math.min(...ys)
  const targets = new Map([...geographic].map(([id, point]) => [id, { x: left + (point.x - west) * scale, y: top + (point.y - north) * scale }]))
  const placed = new Map<string, NetworkPoint>()
  for (const section of sections) {
    const run = sectionPath(section.ids, targets), length = run.slice(1).reduce((sum, point, index) => sum + distance(run[index], point), 0)
    if (length / (section.ids.length - 1) < minStep) return null
    section.ids.forEach((id, index) => placed.set(id, index === 0 ? { ...run[0] } : index === section.ids.length - 1 ? { ...run.at(-1)! } : atDistance(run, length * index / (section.ids.length - 1))))
  }
  const positions = nodes.map(node => placed.get(node.id)!)
  if (positions.some(point => !point)) return null
  // Never coalesce unrelated stations, nor hide insufficient space behind a successful layout.
  for (let index = 0; index < positions.length; index++) {
    if (positions.slice(index + 1).some(other => distance(positions[index], other) < minStep)) return null
  }
  const columns = Math.max(1, Math.floor(area.width / minStep)), rows = Math.max(1, Math.floor(area.height / minStep))
  const cellWidth = area.width / columns, cellHeight = area.height / rows
  return { positions: positions.map(point => ({ ...point, cell: { x: area.x + Math.min(columns - 1, Math.max(0, Math.floor((point.x - area.x) / cellWidth))) * cellWidth, y: area.y + Math.min(rows - 1, Math.max(0, Math.floor((point.y - area.y) / cellHeight))) * cellHeight, width: cellWidth, height: cellHeight } })), grid: { area, columns, rows, inset } }
}
