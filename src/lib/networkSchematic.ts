import type { Coordinate, ScenarioRoute, ScenarioStation } from '../types'
import type { Baseline } from './baseline'
import { routeColor } from './scenario'
import { schematicAreas, schematicStations, transferBadges, wrapBadgeText, type PlacedBadge, type TransferBadge } from './schematicLayout'
import type { Rect } from './routeImage'
import { routeNetworkEdges, type NetworkEdge } from './networkSchematicRouting'
import { flowNetworkLayout } from './networkSchematicFlow'
import { centerNetworkSchematic, networkStationExtent, schematicSpacing } from './schematicSpacing'

export type NetworkNode = { id: string; name: string; coordinate: Coordinate; stations: ScenarioStation[]; routeIds: string[] }
export type NetworkPath = { id: string; name: string; color: string; nodeIds: string[] }
export type NetworkTopology = { nodes: NetworkNode[]; paths: NetworkPath[]; excludedStations: number; excludedRoutes: number }
export type NetworkStop = NetworkNode & { x: number; y: number; cell: Rect; label: Rect; labelSide: 'below' | 'right'; badges: PlacedBadge[] }
export type NetworkSchematicLayout = Omit<NetworkTopology, 'nodes'> & { nodes: NetworkStop[]; edges: NetworkEdge[]; radius: number; normalRadius: number; fontSize: number; badgeSize: number; legend: Rect }

/** 환승 설정이 같은 역만 공유 노드로 묶는다. 같은 이름·좌표 및 기존역 연결은 가상 환승의 근거가 아니다. */
export function networkTopology(routes: readonly ScenarioRoute[]): NetworkTopology {
  const nodes = new Map<string, NetworkNode>()
  const paths: NetworkPath[] = []
  let excludedStations = 0, excludedRoutes = 0
  for (const route of routes) {
    const stops = schematicStations(route)
    excludedStations += route.stations.length - stops.length
    if (stops.length < 2) { excludedRoutes++; continue }
    const nodeIds = stops.map(station => {
      const interchangeId = station.interchangeId
      const id = interchangeId ? `interchange:${interchangeId}` : `station:${JSON.stringify([route.id, station.id])}`
      const existing = nodes.get(id)
      if (existing) {
        existing.stations.push(station)
        if (!existing.routeIds.includes(route.id)) existing.routeIds.push(route.id)
        const names = [...new Set(existing.stations.map(item => item.name.trim() || '이름 없는 역'))]
        existing.name = names.join(' / ')
      } else nodes.set(id, { id, name: station.name.trim() || '이름 없는 역', coordinate: [...station.coordinate], stations: [station], routeIds: [route.id] })
      return id
    })
    paths.push({ id: route.id, name: route.name.trim() || '이름 없는 노선', color: routeColor(route), nodeIds })
  }
  if (!paths.length) throw Error('전체 노선도에는 선 위 정차역이 2개 이상인 노선이 필요합니다.')
  return { nodes: [...nodes.values()], paths, excludedStations, excludedRoutes }
}

/** 정차 순서는 경로가 보존하고, 지리 방향에 가까운 빈 칸에 각 역의 이름과 환승 배지를 함께 예약한다. */
export function networkSchematicLayout(routes: readonly ScenarioRoute[], baseline: Pick<Baseline, 'stations' | 'lines'>, area: Rect, fontSize: number, measure: (text: string, size: number, weight?: 500 | 700) => number): NetworkSchematicLayout {
  const { content, legend } = schematicAreas(area, fontSize)
  area = content
  const topology = networkTopology(routes)
  const { nodes } = topology
  const lineWidth = Math.max(4, fontSize * .28)
  const maxLaneOffset = (topology.paths.length - 1) / 2 * lineWidth * 1.35
  const radius = Math.max(7, fontSize * .43, maxLaneOffset + lineWidth)
  const normalRadius = Math.max(4, fontSize * .25, maxLaneOffset + lineWidth / 2)
  const badgeSize = Math.max(12, Math.round(fontSize * .8))
  const inset = Math.max(fontSize, maxLaneOffset + lineWidth / 2 + 3)
  // 바깥 채널과 나란히 그리는 모든 노선색이 칸 안의 역·글자를 침범하지 않게 여백을 예약한다.
  const { gap, labelHeight } = schematicSpacing(fontSize)
  const packingGap = Math.max(gap, inset + maxLaneOffset + lineWidth / 2 + 4)
  const lineHeight = Math.ceil(badgeSize * 1.3)
  const initialBadges = nodes.map(node => node.stations.flatMap(station => transferBadges(station, baseline)))
  const serviceIds = new Set(initialBadges.flat().map(badge => badge.lineId))
  const context = baseline.lines.filter(line => serviceIds.has(line.id))
  const prepared = nodes.map(node => {
    const badges = new Map<string, TransferBadge>()
    node.stations.forEach(station => transferBadges(station, baseline, context).forEach(badge => badges.set(badge.lineId, badge)))
    return { node, labelWidth: Math.ceil(measure(node.name, fontSize, node.routeIds.length > 1 || node.stations.some(station => station.connectsToStationId) ? 700 : 500)), badges: [...badges.values()] }
  })
  const flowing = flowNetworkLayout(topology, prepared, area, fontSize, measure, { radius, normalRadius, lineWidth, badgeSize })
  if (flowing) return centerNetworkSchematic({ ...topology, ...flowing, radius, normalRadius, fontSize, badgeSize, legend }, area)
  const minimumBadgeWidth = prepared.flatMap(item => item.badges).reduce((width, badge) => Math.max(width, /^\d+$/.test(badge.text) ? measure(badge.text, badgeSize) + badgeSize : Math.max(...[...badge.text].map(char => measure(char, badgeSize))) + badgeSize), 0)
  const widest = Math.max(...prepared.map(item => item.labelWidth), radius * 2, minimumBadgeWidth)
  const maxColumns = Math.min(nodes.length, Math.floor(area.width / (widest + packingGap * 2)))
  if (!maxColumns) {
    if (widest + gap * 2 > area.width) throw Error('역명이 너무 길어 전체 노선도에 담을 수 없습니다. 이름을 줄이거나 더 큰 이미지 크기를 선택해 주세요.')
    throw Error('노선이 많아 연결 경로의 여백을 확보할 수 없습니다. 고해상도 또는 다른 이미지 크기를 선택해 주세요.')
  }
  type BadgeRows = (Omit<PlacedBadge, 'box'> & { width: number; height: number })[][]
  const badgesFor = (columns: number): BadgeRows[] => prepared.map(stop => {
    const available = area.width / columns - packingGap * 2
    const rows: BadgeRows = [], row: BadgeRows[number] = []
    let width = 0
    for (const badge of stop.badges) {
      const shape = /^\d+$/.test(badge.text) ? 'circle' as const : 'pill' as const
      const lines = shape === 'circle' ? [badge.text] : wrapBadgeText(badge.text, available - badgeSize, text => measure(text, badgeSize))
      const textWidth = Math.max(...lines.map(line => measure(line, badgeSize)))
      let badgeWidth = Math.ceil(textWidth + badgeSize), height = Math.ceil(lines.length * lineHeight + badgeSize / 2)
      if (shape === 'circle') { badgeWidth = Math.max(badgeWidth, height); height = badgeWidth }
      if (badgeWidth > available) throw Error('환승 정보가 이 크기의 전체 노선도에 맞지 않습니다. 더 큰 이미지 크기를 선택해 주세요.')
      if (row.length && width + gap + badgeWidth > available) { rows.push(row.splice(0)); width = 0 }
      width += (row.length ? gap : 0) + badgeWidth
      row.push({ ...badge, shape, lines, lineHeight, width: badgeWidth, height })
    }
    if (row.length) rows.push(row)
    return rows
  })
  const candidates: { columns: number; rows: number; badges: BadgeRows[]; height: number; score: number }[] = []
  const idealColumns = Math.sqrt(nodes.length * area.width / area.height)
  const longitudeSpan = Math.max(...nodes.map(node => node.coordinate[0])) - Math.min(...nodes.map(node => node.coordinate[0]))
  const latitudeSpan = Math.max(...nodes.map(node => node.coordinate[1])) - Math.min(...nodes.map(node => node.coordinate[1]))
  for (let columns = 1; columns <= maxColumns; columns++) {
    if (longitudeSpan > 1e-7 && columns < 2) continue
    const badges = badgesFor(columns)
    const maxBadgeHeight = Math.max(0, ...badges.map(rows => rows.reduce((height, row) => height + Math.max(...row.map(item => item.height)), 0) + Math.max(0, rows.length - 1) * gap))
    const height = networkStationExtent(radius, true, true) * 2 + packingGap * 2 + gap * 2 + labelHeight + maxBadgeHeight
    const rows = Math.max(latitudeSpan > 1e-7 ? 2 : 1, Math.ceil(nodes.length / columns))
    if (rows * height <= area.height) candidates.push({ columns, rows, badges, height, score: Math.abs(columns - idealColumns) })
  }
  const chosen = candidates.sort((a, b) => a.score - b.score)[0]
  if (!chosen) throw Error('역이나 환승 정보가 많아 이 크기의 전체 노선도에 담을 수 없습니다. 고해상도 또는 다른 이미지 크기를 선택해 주세요.')
  const { columns, rows, badges } = chosen
  const stepX = area.width / columns, stepY = area.height / rows
  const meanLat = nodes.reduce((sum, node) => sum + node.coordinate[1], 0) / nodes.length * Math.PI / 180
  const geographic = nodes.map(node => ({ x: node.coordinate[0] * Math.cos(meanLat), y: -node.coordinate[1] }))
  const west = Math.min(...geographic.map(point => point.x)), east = Math.max(...geographic.map(point => point.x))
  const north = Math.min(...geographic.map(point => point.y)), south = Math.max(...geographic.map(point => point.y))
  const target = geographic.map(point => ({ x: east === west ? (columns - 1) / 2 : (point.x - west) / (east - west) * (columns - 1), y: south === north ? (rows - 1) / 2 : (point.y - north) / (south - north) * (rows - 1) }))
  const cells = Array.from({ length: columns * rows }, (_, index) => ({ column: index % columns, row: Math.floor(index / columns) }))
  const allocation = new Map<number, typeof cells[number]>()
  // 공유 환승역 자리를 먼저 정해 모든 노선이 같은 점을 사용하게 한다.
  const order = nodes.map((_node, index) => index).sort((a, b) => nodes[b].routeIds.length - nodes[a].routeIds.length)
  for (const index of order) {
    const point = target[index]
    let best = 0, distance = Infinity
    cells.forEach((cell, candidate) => {
      const cost = (cell.column - point.x) ** 2 + (cell.row - point.y) ** 2
      if (cost < distance) { distance = cost; best = candidate }
    })
    allocation.set(index, cells.splice(best, 1)[0])
  }
  const neighbours = new Map(nodes.map(node => [node.id, new Set<string>()]))
  topology.paths.forEach(path => path.nodeIds.forEach((id, index) => {
    if (index) neighbours.get(id)!.add(path.nodeIds[index - 1])
    if (index + 1 < path.nodeIds.length) neighbours.get(id)!.add(path.nodeIds[index + 1])
  }))
  const nodeIndex = new Map(nodes.map((node, index) => [node.id, index]))
  const stops = prepared.map((stop, index): NetworkStop => {
    const cell = allocation.get(index)!
    const x = area.x + stepX * (cell.column + .5)
    const slotY = area.y + stepY * cell.row + (stepY - chosen.height) / 2
    const y = slotY + packingGap + radius
    let horizontal = 0, vertical = 0
    neighbours.get(stop.node.id)!.forEach(id => {
      const other = allocation.get(nodeIndex.get(id)!)!
      horizontal += Math.abs(other.column - cell.column) * stepX
      vertical += Math.abs(other.row - cell.row) * stepY
    })
    const availableRight = stepX / 2 - radius - packingGap * 2
    const rowWidths = badges[index].map(row => row.reduce((width, badge) => width + badge.width, 0) + Math.max(0, row.length - 1) * gap)
    const sideFits = stop.labelWidth <= availableRight && rowWidths.every(width => width <= availableRight)
    const labelSide = vertical > horizontal * 1.1 && sideFits ? 'right' as const : 'below' as const
    const shared = stop.node.routeIds.length > 1, linked = shared || stop.node.stations.some(station => station.connectsToStationId)
    const extent = networkStationExtent(linked ? radius : normalRadius, linked, shared)
    const label = { x: labelSide === 'right' ? x + extent + gap : x - stop.labelWidth / 2, y: labelSide === 'right' ? y - labelHeight / 2 : y + extent + gap, width: stop.labelWidth, height: labelHeight }
    let badgeY = label.y + label.height + gap
    const placed = badges[index].flatMap(row => {
      const width = row.reduce((total, item) => total + item.width, 0) + (row.length - 1) * gap
      const rowHeight = Math.max(...row.map(item => item.height))
      let badgeX = labelSide === 'right' ? label.x : x - width / 2
      const result = row.map(badge => {
        const box = { x: badgeX, y: badgeY + (rowHeight - badge.height) / 2, width: badge.width, height: badge.height }
        badgeX += badge.width + gap
        return { ...badge, box }
      })
      badgeY += rowHeight + gap
      return result
    })
    return { ...stop.node, x, y, cell: { x: area.x + stepX * cell.column, y: area.y + stepY * cell.row, width: stepX, height: stepY }, label, labelSide, badges: placed }
  })
  const edges = routeNetworkEdges(stops, topology.paths, { area, columns, rows, inset }, radius, lineWidth)
  return centerNetworkSchematic({ ...topology, nodes: stops, edges, radius, normalRadius, fontSize, badgeSize, legend }, area)
}
