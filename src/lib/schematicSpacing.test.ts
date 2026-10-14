import { describe, expect, it } from 'vitest'
import type { RailLine, ScenarioRoute } from '../types'
import { schematicAreas, schematicLayout } from './schematicLayout'
import { networkSchematicLayout } from './networkSchematic'
import { centerNetworkSchematic, centerSingleSchematic, networkSchematicArtworkBounds, networkStationExtent, schematicSpacing, singleSchematicArtworkBounds, singleStationExtent } from './schematicSpacing'
import { networkEdgeAvoidsStops } from './networkSchematicRouting'
import type { Rect } from './routeImage'

const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size * .8
const route = (count = 3): ScenarioRoute => ({ id: 'single', name: '단일 노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 37]] }, stations: Array.from({ length: count }, (_, index) => ({ id: `s${index}`, name: `정차역 ${index}`, coordinate: [127 + index / (count - 1), 37], along: { segment: 0, t: index / (count - 1) } })) })
const frame = { x: 40, y: 170, width: 1120, height: 410 }
const linkedData = { stations: [{ id: 'baseline', name: '기존 환승역', lineIds: ['a', 'b', 'c'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }], lines: [
  { id: 'a', name: '1호선', status: 'operating' }, { id: 'b', name: '2호선', status: 'operating' }, { id: 'c', name: '계획 노선', status: 'concept' },
] as RailLine[] }
const network = (): ScenarioRoute[] => [
  { id: 'horizontal', name: '동서선', color: '#ff0011', geometry: { type: 'LineString', coordinates: [[126, 37], [127, 37], [128, 37]] }, stations: [
    { id: 'h1', name: '서쪽', coordinate: [126, 37], along: { segment: 0, t: 0 } },
    { id: 'h2', name: '중앙', coordinate: [127, 37], along: { segment: 1, t: 0 }, interchangeId: 'hub' },
    { id: 'h3', name: '동쪽', coordinate: [128, 37], along: { segment: 1, t: 1 } },
  ] },
  { id: 'vertical', name: '남북선', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127, 38], [127, 37], [127, 36]] }, stations: [
    { id: 'v1', name: '북쪽', coordinate: [127, 38], along: { segment: 0, t: 0 } },
    { id: 'v2', name: '중앙', coordinate: [127, 37], along: { segment: 1, t: 0 }, interchangeId: 'hub' },
    { id: 'v3', name: '남쪽', coordinate: [127, 36], along: { segment: 1, t: 1 } },
  ] },
]
function balanced(bounds: Rect, content: Rect) {
  expect(bounds.x - content.x).toBeCloseTo(content.x + content.width - bounds.x - bounds.width, 8)
  expect(bounds.y - content.y).toBeCloseTo(content.y + content.height - bounds.y - bounds.height, 8)
  expect(bounds.x).toBeGreaterThanOrEqual(content.x - 1e-7)
  expect(bounds.y).toBeGreaterThanOrEqual(content.y - 1e-7)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(content.x + content.width + 1e-7)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(content.y + content.height + 1e-7)
}

describe('consistent schematic spacing and painted bounds', () => {
  it.each([12, 16, 19, 28])('reserves common frame inset, legend and content separation at %ipx', size => {
    const spacing = schematicSpacing(size), areas = schematicAreas(frame, size)
    expect(spacing).toEqual({ gap: Math.max(8, Math.round(size * .6)), inset: Math.max(8, Math.round(size * .6)) * 2, legendHeight: Math.ceil(size * 1.6), labelHeight: Math.ceil(size * 1.4) })
    expect(areas.content.x - frame.x).toBe(spacing.inset)
    expect(areas.content.y - frame.y).toBe(spacing.inset)
    expect(frame.x + frame.width - areas.content.x - areas.content.width).toBe(spacing.inset)
    expect(areas.legend.y - areas.content.y - areas.content.height).toBe(spacing.gap)
    expect(frame.y + frame.height - areas.legend.y - areas.legend.height).toBe(spacing.inset)
  })
  it('uses the same symbol-to-name gap for normal and linked single-route stops', () => {
    const input = route(); input.stations[1].connectsToStationId = 'baseline'
    const diagram = schematicLayout(input, linkedData, frame, 19, measure), { gap } = schematicSpacing(19)
    for (const stop of diagram.stops) {
      const linked = !!stop.station.connectsToStationId || !!stop.station.interchangeId
      const extent = singleStationExtent(linked ? diagram.transferRadius : diagram.radius, linked)
      expect(stop.y - extent - stop.label.y - stop.label.height).toBeCloseTo(gap, 10)
      if (stop.badges.length) expect(stop.badges[0].box.y - stop.y - extent).toBeCloseTo(gap, 10)
    }
    const badges = diagram.stops[1].badges
    for (let index = 1; index < badges.length; index++) {
      const first = badges[index - 1].box, next = badges[index].box
      if (Math.abs(first.y - next.y) < 1e-7) expect(next.x - first.x - first.width).toBeCloseTo(gap, 10)
    }
    balanced(singleSchematicArtworkBounds(diagram), schematicAreas(frame, 19).content)
  })
  it('uses painted network symbol extents and one label-to-badge gap without changing line routing', () => {
    const input = network(); input[0].stations[0].connectsToStationId = 'baseline'
    const diagram = networkSchematicLayout(input, linkedData, { ...frame, height: 700 }, 19, measure), { gap } = schematicSpacing(19)
    for (const node of diagram.nodes) {
      const shared = node.routeIds.length > 1, linked = shared || node.stations.some(station => station.connectsToStationId)
      const extent = networkStationExtent(linked ? diagram.radius : diagram.normalRadius, linked, shared)
      const onRight = node.label.x > node.x + extent, onLeft = node.label.x + node.label.width < node.x - extent
      const gapX = onRight ? node.label.x - node.x - extent : onLeft ? node.x - extent - node.label.x - node.label.width : Infinity
      const gapY = node.label.y >= node.y ? node.label.y - node.y - extent : node.y - extent - node.label.y - node.label.height
      // Obstacle avoidance may choose a wider alternative; the base gap remains the minimum.
      const positiveGaps = [gapX, gapY].filter(distance => Number.isFinite(distance) && distance >= 0)
      expect(positiveGaps.length).toBeGreaterThan(0)
      expect(Math.min(...positiveGaps)).toBeGreaterThanOrEqual(gap - 1e-7)
      if (node.badges.length) {
        const badgeTop = Math.min(...node.badges.map(badge => badge.box.y)), badgeBottom = Math.max(...node.badges.map(badge => badge.box.y + badge.box.height))
        expect(badgeTop > node.label.y ? badgeTop - node.label.y - node.label.height : node.label.y - badgeBottom).toBeCloseTo(gap, 10)
      }
    }
    for (const edge of diagram.edges) expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
    balanced(networkSchematicArtworkBounds(diagram), schematicAreas({ ...frame, height: 700 }, 19).content)
  })
  it.each([
    [{ x: 20, y: 100, width: 720, height: 500 }, 16],
    [{ x: 40, y: 170, width: 1120, height: 900 }, 19],
    [{ x: 80, y: 250, width: 1800, height: 1450 }, 28],
  ] as [Rect, number][])('centers short, wrapped and shared artwork inside %j at %ipx', (area, size) => {
    const content = schematicAreas(area, size).content
    for (const count of [3, 13]) {
      const input = route(count)
      input.stations[1].connectsToStationId = 'baseline'
      const saved = JSON.stringify(input)
      const diagram = schematicLayout(input, linkedData, area, size, measure)
      balanced(singleSchematicArtworkBounds(diagram), content)
      expect(JSON.stringify(input)).toBe(saved)
      expect(diagram.fontSize).toBe(size)
      if (diagram.rows > 1) expect(diagram.turns).toBeDefined()
    }
    const input = network(), saved = JSON.stringify(input), diagram = networkSchematicLayout(input, baseline, area, size, measure)
    balanced(networkSchematicArtworkBounds(diagram), content)
    expect(JSON.stringify(input)).toBe(saved)
    expect(diagram.edges.every(edge => edge.points.length === 2)).toBe(true)
  })
  it('centers by one rigid translation while keeping text sizes, strokes, legend and station geometry intact', () => {
    const diagram = networkSchematicLayout(network(), baseline, frame, 19, measure)
    const original = JSON.stringify(diagram)
    const shifted = { ...diagram, nodes: diagram.nodes.map(node => ({ ...node, x: node.x + 20, y: node.y - 30, cell: { ...node.cell, x: node.cell.x + 20, y: node.cell.y - 30 }, label: { ...node.label, x: node.label.x + 20, y: node.label.y - 30 }, badges: node.badges.map(badge => ({ ...badge, box: { ...badge.box, x: badge.box.x + 20, y: badge.box.y - 30 } })) })), edges: diagram.edges.map(edge => ({ ...edge, points: edge.points.map(point => ({ x: point.x + 20, y: point.y - 30 })) })) }
    const centered = centerNetworkSchematic(shifted, schematicAreas(frame, 19).content)
    centered.nodes.forEach((node, index) => {
      expect(node.x).toBeCloseTo(diagram.nodes[index].x, 8)
      expect(node.y).toBeCloseTo(diagram.nodes[index].y, 8)
      expect(node.label.width).toBe(diagram.nodes[index].label.width)
      expect(node.label.height).toBe(diagram.nodes[index].label.height)
    })
    expect(centered.fontSize).toBe(diagram.fontSize)
    expect(centered.radius).toBe(diagram.radius)
    expect(centered.legend).toEqual(diagram.legend)
    expect(centered.edges.map(edge => edge.lineWidth)).toEqual(diagram.edges.map(edge => edge.lineWidth))
    expect(JSON.stringify(diagram)).toBe(original)
    const single = schematicLayout(route(13), baseline, frame, 19, measure)
    const centeredSingle = centerSingleSchematic(single, schematicAreas(frame, 19).content)
    expect(centeredSingle.turns!.left).toBeCloseTo(single.turns!.left, 8)
    expect(centeredSingle.turns!.right).toBeCloseTo(single.turns!.right, 8)
  })
})
