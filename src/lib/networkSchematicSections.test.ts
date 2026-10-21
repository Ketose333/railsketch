import { describe, expect, it } from 'vitest'
import type { RailLine, ScenarioRoute } from '../types'
import { networkSchematicLayout, networkTopology, type NetworkSchematicLayout } from './networkSchematic'
import { networkEdgeAvoidsStops, networkSegmentIntersectsRect } from './networkSchematicRouting'
import { sectionNetworkPositions } from './networkSchematicSections'

const area = { x: 40, y: 80, width: 2400, height: 1600 }
const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size * .7
type Point = [number, number]
function route(id: string, points: Point[], hubs: Record<number, string> = {}): ScenarioRoute {
  const coordinates = points.map(([x, y]): Point => [127 + x * .01, 37 - y * .01])
  return { id, name: id, color: id === 'A' ? '#004A85' : '#D9485F', geometry: { type: 'LineString', coordinates }, stations: coordinates.map((coordinate, index) => ({ id: `${id}-${index}`, name: `${id}${index}`, coordinate, along: { segment: Math.min(index, coordinates.length - 2), t: index === coordinates.length - 1 ? 1 : 0 }, ...(hubs[index] ? { interchangeId: hubs[index] } : {}) })) }
}
const stops = (diagram: NetworkSchematicLayout, id: string) => diagram.paths.find(path => path.id === id)!.nodeIds.map(nodeId => diagram.nodes.find(node => node.id === nodeId)!)
function clear(diagram: NetworkSchematicLayout) {
  const boxes = diagram.nodes.flatMap(node => [node.label, ...node.badges.map(badge => badge.box)])
  boxes.forEach((box, index) => {
    expect(box.x).toBeGreaterThanOrEqual(area.x)
    expect(box.y).toBeGreaterThanOrEqual(area.y)
    expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width)
    expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height)
    boxes.slice(index + 1).forEach(other => expect(box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height).toBe(false))
  })
  for (const edge of diagram.edges) {
    expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
    for (let index = 1; index < edge.points.length; index++) {
      const previous = edge.points[index - 1], point = edge.points[index], dx = Math.abs(point.x - previous.x), dy = Math.abs(point.y - previous.y)
      expect(Math.min(dx, dy, Math.abs(dx - dy))).toBeLessThan(1e-6)
      boxes.forEach(box => expect(networkSegmentIntersectsRect(previous, point, box, edge.lineWidth / 2)).toBe(false))
    }
  }
}
function equalDistances(points: { x: number; y: number }[]) {
  const distances = points.slice(1).map((point, index) => Math.hypot(point.x - points[index].x, point.y - points[index].y))
  distances.slice(1).forEach(distance => expect(distance).toBeCloseTo(distances[0], 6))
}

describe('continuous network sections', () => {
  it('keeps an L-shaped service on two continuous, evenly spaced runs instead of per-stop doglegs', () => {
    const input = [route('A', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]])], before = JSON.stringify(input)
    const diagram = networkSchematicLayout(input, baseline, area, 18, measure), nodes = stops(diagram, 'A')
    expect(new Set(nodes.slice(0, 3).map(node => node.y)).size).toBe(1)
    expect(new Set(nodes.slice(2).map(node => node.x)).size).toBe(1)
    equalDistances(nodes.slice(0, 3)); equalDistances(nodes.slice(2))
    expect(diagram.edges.every(edge => edge.points.length === 2)).toBe(true)
    expect(JSON.stringify(input)).toBe(before)
    clear(diagram)
  })
  it('keeps a U-shaped service progressing down, across and back up without flattening its return leg', () => {
    const diagram = networkSchematicLayout([route('A', [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [2, 1], [2, 0]])], baseline, area, 18, measure), nodes = stops(diagram, 'A')
    expect(new Set(nodes.slice(0, 3).map(node => node.x)).size).toBe(1)
    expect(new Set(nodes.slice(2, 5).map(node => node.y)).size).toBe(1)
    expect(new Set(nodes.slice(4).map(node => node.x)).size).toBe(1)
    expect(nodes[2].y).toBeGreaterThan(nodes[0].y)
    expect(nodes[6].y).toBeLessThan(nodes[4].y)
    equalDistances(nodes.slice(0, 3)); equalDistances(nodes.slice(2, 5)); equalDistances(nodes.slice(4))
    expect(diagram.edges.every(edge => edge.points.length === 2)).toBe(true)
    clear(diagram)
  })
  it('keeps distinct sections between two explicit interchanges without forcing both services onto one track', () => {
    const input = [route('A', [[-1, 0], [0, 0], [1, 0], [2, 0], [3, 0]], { 1: 'west', 3: 'east' }), route('B', [[0, -1], [0, 0], [0, 1], [1, 1], [2, 1], [2, 0], [2, -1]], { 1: 'west', 5: 'east' })], before = JSON.stringify(input)
    const diagram = networkSchematicLayout(input, baseline, area, 18, measure), a = stops(diagram, 'A'), b = stops(diagram, 'B')
    expect(a[1]).toBe(b[1]); expect(a[3]).toBe(b[5])
    expect(new Set(a.map(node => node.y)).size).toBe(1)
    expect(b.slice(2, 5).every(node => node.y > a[1].y)).toBe(true)
    expect(new Set(b.slice(2, 5).map(node => node.y)).size).toBe(1)
    expect(diagram.nodes).toHaveLength(10)
    expect(diagram.edges.every(edge => edge.points.length === 2)).toBe(true)
    expect(JSON.stringify(input)).toBe(before)
    clear(diagram)
  })
  it('does not repeat the same dogleg at every stop on a sloping run', () => {
    const diagram = networkSchematicLayout([route('A', [[0, 0], [.2, .4], [1, 1.1], [2, 2], [3, 3]])], baseline, area, 18, measure)
    expect(diagram.edges.reduce((sum, edge) => sum + edge.points.length - 2, 0)).toBeLessThanOrEqual(1)
    clear(diagram)
  })
  it('keeps section order after renaming, geographic translation/scaling and reversing the saved service', () => {
    const input = route('unrelated-name', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]])
    input.geometry.coordinates = input.geometry.coordinates.slice().reverse().map(([x, y]): Point => [130 + (x - 127) * 1.7, 35 + (y - 37) * 1.7])
    input.stations = input.stations.slice().reverse().map((station, index, all) => ({ ...station, id: `renamed-${index}`, name: `역${index}`, coordinate: [...input.geometry.coordinates[index]], along: { segment: Math.min(index, all.length - 2), t: index === all.length - 1 ? 1 : 0 } }))
    const diagram = networkSchematicLayout([input], baseline, area, 18, measure), nodes = stops(diagram, input.id)
    expect(new Set(nodes.slice(0, 3).map(node => node.x)).size).toBe(1)
    expect(nodes[0].y).toBeGreaterThan(nodes[2].y)
    expect(new Set(nodes.slice(2).map(node => node.y)).size).toBe(1)
    expect(nodes[2].x).toBeGreaterThan(nodes[4].x)
    clear(diagram)
  })
  it('retains baseline transfer badges while reserving clear space alongside a bent service', () => {
    const input = route('A', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]])
    input.stations[2].connectsToStationId = 'existing'
    const lines = [{ id: 'line', name: '기존 연결선', status: 'operating' } as RailLine]
    const data = { lines, stations: [{ id: 'existing', name: '기존역', lineIds: ['line'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }] }
    const diagram = networkSchematicLayout([input], data, area, 18, measure)
    expect(diagram.nodes.flatMap(node => node.badges).map(badge => badge.lineId)).toEqual(['line'])
    expect(stops(diagram, 'A')[2].stations[0].connectsToStationId).toBe('existing')
    clear(diagram)
  })
  it('rejects a candidate that would coincide unrelated stations or cannot fit minimum station spacing', () => {
    const l = route('A', [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]])
    const independent = route('B', [[0, 0], [1, 0]])
    expect(sectionNetworkPositions(networkTopology([l, independent]), area, { x: 50, y: 50 }, 50, 30)).toBeNull()
    expect(sectionNetworkPositions(networkTopology([l]), { x: 0, y: 0, width: 100, height: 100 }, { x: 20, y: 20 }, 50, 30)).toBeNull()
    expect(sectionNetworkPositions(networkTopology([l]), { x: 0, y: 0, width: 100, height: 100 }, { x: 50, y: 50 }, 50, 30)).toBeNull()
  })
})
