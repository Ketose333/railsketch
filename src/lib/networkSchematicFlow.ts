import type { NetworkNode, NetworkSchematicLayout, NetworkStop, NetworkTopology } from './networkSchematic'
import { networkEdgeAvoidsStops, networkSegmentIntersectsRect, routeNetworkEdges, type NetworkRoutingGrid } from './networkSchematicRouting'
import type { Rect } from './routeImage'
import { wrapBadgeText, type PlacedBadge, type TransferBadge } from './schematicLayout'
import { networkStationExtent, schematicSpacing } from './schematicSpacing'
import { sectionNetworkPositions } from './networkSchematicSections'

type PreparedStop = { node: NetworkNode; labelWidth: number; badges: TransferBadge[] }
type Sizes = { radius: number; normalRadius: number; lineWidth: number; badgeSize: number }
type Direction = { axis: 'horizontal' | 'vertical' | 'diagonal'; x: number; y: number }
type AxisLayout = { rank: number[]; count: number }
type BadgeRow = (Omit<PlacedBadge, 'box'> & { width: number; height: number })[]

/** Route orientation follows its whole stop sequence, rather than each short geographic leg. */
function directions(topology: NetworkTopology): Direction[] | null {
  const byId = new Map(topology.nodes.map(node => [node.id, node]))
  const latitude = topology.nodes.reduce((sum, node) => sum + node.coordinate[1], 0) / topology.nodes.length * Math.PI / 180
  const longitudeScale = Math.cos(latitude)
  const result: Direction[] = []
  for (const path of topology.paths) {
    if (new Set(path.nodeIds).size !== path.nodeIds.length) return null
    const first = byId.get(path.nodeIds[0])!, last = byId.get(path.nodeIds.at(-1)!)!
    const dx = (last.coordinate[0] - first.coordinate[0]) * longitudeScale, dy = first.coordinate[1] - last.coordinate[1]
    if (Math.abs(dx) + Math.abs(dy) < 1e-10) return null
    const ratio = Math.abs(dx) / Math.max(1e-12, Math.abs(dy))
    result.push({ axis: ratio > 1.5 ? 'horizontal' : ratio < 1 / 1.5 ? 'vertical' : 'diagonal', x: Math.sign(dx), y: Math.sign(dy) })
  }
  return result
}

/** Parallel-to-route coordinates retain stop order; perpendicular coordinates share one route track. */
function axisLayout(topology: NetworkTopology, direction: Direction[], axis: 'x' | 'y'): AxisLayout | null {
  const { nodes, paths } = topology, indices = new Map(nodes.map((node, index) => [node.id, index]))
  const parents = nodes.map((_node, index) => index)
  const root = (index: number): number => parents[index] === index ? index : parents[index] = root(parents[index])
  const merge = (a: number, b: number) => { parents[root(b)] = root(a) }
  paths.forEach((path, index) => {
    if ((axis === 'x' && direction[index].axis === 'vertical') || (axis === 'y' && direction[index].axis === 'horizontal')) {
      path.nodeIds.slice(1).forEach(id => merge(indices.get(path.nodeIds[0])!, indices.get(id)!))
    }
  })
  const groups = [...new Set(nodes.map((_node, index) => root(index)))].map(id => {
    const members = nodes.filter((_node, index) => root(index) === id)
    const geographic = members.reduce((sum, node) => sum + (axis === 'x' ? node.coordinate[0] : -node.coordinate[1]), 0) / members.length
    return { id, geographic, following: new Set<number>(), incoming: 0 }
  })
  const byId = new Map(groups.map(group => [group.id, group]))
  for (let pathIndex = 0; pathIndex < paths.length; pathIndex++) {
    const d = direction[pathIndex]
    if (axis === 'x' && d.axis === 'vertical' || axis === 'y' && d.axis === 'horizontal') continue
    const sign = d[axis]
    if (!sign) return null
    const ids = sign > 0 ? paths[pathIndex].nodeIds : paths[pathIndex].nodeIds.slice().reverse()
    for (let index = 1; index < ids.length; index++) {
      const a = root(indices.get(ids[index - 1])!), b = root(indices.get(ids[index])!)
      if (a === b) return null // Multiple transfer constraints cannot use one straight track.
      const group = byId.get(a)!
      if (!group.following.has(b)) { group.following.add(b); byId.get(b)!.incoming++ }
    }
  }
  const available = groups.filter(group => !group.incoming), ordered: number[] = []
  while (available.length) {
    available.sort((a, b) => a.geographic - b.geographic || a.id - b.id)
    const next = available.shift()!
    ordered.push(next.id)
    for (const id of next.following) { const group = byId.get(id)!; if (--group.incoming === 0) available.push(group) }
  }
  if (ordered.length !== groups.length) return null
  const ranks = new Map(ordered.map((id, index) => [id, index]))
  return { rank: nodes.map((_node, index) => ranks.get(root(index))!), count: ordered.length }
}

const overlaps = (a: Rect, b: Rect, margin = 0) => a.x < b.x + b.width + margin && b.x < a.x + a.width + margin && a.y < b.y + b.height + margin && b.y < a.y + a.height + margin
const inside = (box: Rect, area: Rect, margin: number) => box.x >= area.x + margin && box.y >= area.y + margin && box.x + box.width <= area.x + area.width - margin && box.y + box.height <= area.y + area.height - margin

/** Place the continuous colored lines first, then fit text into the free space alongside them. */
export function flowNetworkLayout(topology: NetworkTopology, prepared: PreparedStop[], area: Rect, fontSize: number, measure: (text: string, size: number) => number, sizes: Sizes): Pick<NetworkSchematicLayout, 'nodes' | 'edges'> | null {
  // Very dense networks use the bounded grid packing instead of a quadratic grouping pass.
  if (topology.nodes.length > 512) return null
  const direction = directions(topology)
  const horizontal = direction && axisLayout(topology, direction, 'x'), vertical = direction && axisLayout(topology, direction, 'y')
  const { radius, normalRadius, lineWidth, badgeSize } = sizes
  const { gap, labelHeight } = schematicSpacing(fontSize)
  const lineHeight = Math.ceil(badgeSize * 1.3)
  const maxBadgeWidth = Math.max(fontSize * 6, Math.min(280, area.width * .28))
  let badgeRows: BadgeRow[][]
  try {
    badgeRows = prepared.map(stop => {
      const rows: BadgeRow[] = [], current: BadgeRow = []
      let width = 0
      for (const badge of stop.badges) {
        const shape = /^\d+$/.test(badge.text) ? 'circle' as const : 'pill' as const
        const lines = shape === 'circle' ? [badge.text] : wrapBadgeText(badge.text, maxBadgeWidth - badgeSize, text => measure(text, badgeSize))
        let badgeWidth = Math.ceil(Math.max(...lines.map(line => measure(line, badgeSize))) + badgeSize), height = Math.ceil(lines.length * lineHeight + badgeSize / 2)
        if (shape === 'circle') { badgeWidth = Math.max(badgeWidth, height); height = badgeWidth }
        if (badgeWidth > maxBadgeWidth) return []
        if (current.length && width + gap + badgeWidth > maxBadgeWidth) { rows.push(current.splice(0)); width = 0 }
        width += (current.length ? gap : 0) + badgeWidth
        current.push({ ...badge, shape, lines, lineHeight, width: badgeWidth, height })
      }
      if (current.length) rows.push(current)
      return rows
    })
  } catch { return null }
  if (prepared.some((stop, index) => stop.badges.length && !badgeRows[index].length)) return null
  const rowWidth = (row: BadgeRow) => row.reduce((sum, badge) => sum + badge.width, 0) + Math.max(0, row.length - 1) * gap
  const blocks = prepared.map((stop, index) => ({ width: Math.max(stop.labelWidth, ...badgeRows[index].map(rowWidth)), height: labelHeight + (badgeRows[index].length ? gap + badgeRows[index].reduce((sum, row) => sum + Math.max(...row.map(badge => badge.height)), 0) + Math.max(0, badgeRows[index].length - 1) * gap : 0) }))
  const widest = Math.max(...blocks.map(block => block.width))
  if (widest + gap * 2 > area.width) return null
  const padX = Math.max(radius + gap + lineWidth, widest / 2 + gap)
  const padY = Math.max(radius + gap + lineWidth, labelHeight + gap * 1.5)
  const availableX = area.width - padX * 2, availableY = area.height - padY * 2
  const minStep = (radius + Math.max(2, radius * .2) + Math.max(2, radius * .3) / 2 + lineWidth + 2) * 2 + lineWidth
  const finish = (positions: Pick<NetworkStop, 'x' | 'y' | 'cell'>[], grid: NetworkRoutingGrid): Pick<NetworkSchematicLayout, 'nodes' | 'edges'> | null => {
    const empty: Rect = { x: area.x - 10000, y: area.y - 10000, width: 0, height: 0 }
    const nodes = prepared.map((stop, index): NetworkStop => ({ ...stop.node,
      ...positions[index],
      label: empty, labelSide: 'below', badges: [],
    }))
    let edges: NetworkSchematicLayout['edges']
    try { edges = routeNetworkEdges(nodes, topology.paths, grid, radius, lineWidth) } catch { return null }
    const occupied: Rect[] = []
    const order = nodes.map((_node, index) => index).sort((a, b) => nodes[b].routeIds.length - nodes[a].routeIds.length || blocks[b].height - blocks[a].height || blocks[b].width - blocks[a].width)
    for (const index of order) {
      const node = nodes[index], block = blocks[index]
      const connected = edges.filter(edge => edge.sourceId === node.id || edge.targetId === node.id)
      const verticalLine = connected.every(edge => {
        const points = edge.sourceId === node.id ? edge.points : edge.points.slice().reverse()
        return Math.abs(points[1].x - node.x) < 1e-7
      })
      const horizontalLine = connected.every(edge => {
        const points = edge.sourceId === node.id ? edge.points : edge.points.slice().reverse()
        return Math.abs(points[1].y - node.y) < 1e-7
      })
      type Candidate = Rect & { side: NetworkStop['labelSide']; align: 'left' | 'right' | 'center'; above: boolean }
      const candidates: Candidate[] = []
      const shared = node.routeIds.length > 1, linked = shared || node.stations.some(station => station.connectsToStationId)
      const extent = networkStationExtent(linked ? radius : normalRadius, linked, shared)
      for (const spacing of [gap, gap * 1.7, gap * 2.5]) {
        const distance = extent + spacing
        const side: Candidate[] = [
          { x: node.x + distance, y: node.y - labelHeight / 2, ...block, side: 'right', align: 'left', above: false },
          { x: node.x - distance - block.width, y: node.y - labelHeight / 2, ...block, side: 'right', align: 'right', above: false },
        ]
        const belowAbove: Candidate[] = [
          { x: node.x - block.width / 2, y: node.y + distance, ...block, side: 'below', align: 'center', above: false },
          { x: node.x - block.width / 2, y: node.y - distance - block.height, ...block, side: 'below', align: 'center', above: true },
        ]
        const corners: Candidate[] = [
          { x: node.x + distance, y: node.y + distance, ...block, side: 'below', align: 'left', above: false },
          { x: node.x - distance - block.width, y: node.y + distance, ...block, side: 'below', align: 'right', above: false },
          { x: node.x + distance, y: node.y - distance - block.height, ...block, side: 'below', align: 'left', above: true },
          { x: node.x - distance - block.width, y: node.y - distance - block.height, ...block, side: 'below', align: 'right', above: true },
        ]
        candidates.push(...(verticalLine ? [...side, ...belowAbove, ...corners] : horizontalLine ? [...belowAbove, ...side, ...corners] : [...corners, ...side, ...belowAbove]))
      }
      const selected = candidates.find(candidate => inside(candidate, area, 3) && !occupied.some(box => overlaps(candidate, box, 6)) &&
        nodes.every(other => !networkSegmentIntersectsRect(other, other, candidate, (other.routeIds.length > 1 || other.stations.some(station => station.connectsToStationId) ? radius : normalRadius) + 4)) &&
        edges.every(edge => edge.points.slice(1).every((point, edgeIndex) => !networkSegmentIntersectsRect(edge.points[edgeIndex], point, candidate, edge.lineWidth / 2 + 4))))
      if (!selected) return null
      occupied.push(selected)
      node.labelSide = selected.side
      const alignedX = (width: number) => selected.x + (selected.align === 'left' ? 0 : selected.align === 'right' ? selected.width - width : (selected.width - width) / 2)
      node.label = { x: alignedX(prepared[index].labelWidth), y: selected.above ? selected.y + selected.height - labelHeight : selected.y, width: prepared[index].labelWidth, height: labelHeight }
      let badgeY = selected.above ? selected.y : selected.y + labelHeight + gap
      node.badges = badgeRows[index].flatMap(row => {
        const height = Math.max(...row.map(badge => badge.height))
        let badgeX = alignedX(rowWidth(row))
        const placed = row.map(badge => {
          const box = { x: badgeX, y: badgeY + (height - badge.height) / 2, width: badge.width, height: badge.height }
          badgeX += badge.width + gap
          return { ...badge, box }
        })
        badgeY += height + gap
        return placed
      })
    }
    if (edges.some(edge => !networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, nodes, radius, lineWidth / 2 + 1))) return null
    return { nodes, edges }
  }
  const inset = radius + lineWidth * 2 + gap
  const sections = sectionNetworkPositions(topology, area, { x: padX, y: padY }, minStep, inset)
  if (sections) {
    const result = finish(sections.positions, sections.grid)
    if (result) return result
  }
  if (!horizontal || !vertical || availableX < 0 || availableY < 0 || horizontal.count > 1 && availableX / (horizontal.count - 1) < minStep || vertical.count > 1 && availableY / (vertical.count - 1) < minStep) return null
  const position = (axis: AxisLayout, index: number, origin: number, available: number, padding: number) => origin + padding + (axis.count === 1 ? available / 2 : available * axis.rank[index] / (axis.count - 1))
  return finish(prepared.map((_stop, index) => ({
    x: position(horizontal, index, area.x, availableX, padX), y: position(vertical, index, area.y, availableY, padY),
    cell: { x: area.x + area.width * horizontal.rank[index] / horizontal.count, y: area.y + area.height * vertical.rank[index] / vertical.count, width: area.width / horizontal.count, height: area.height / vertical.count },
  })), { area, columns: horizontal.count, rows: vertical.count, inset })
}
