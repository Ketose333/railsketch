import { describe, expect, it } from 'vitest'
import type { RailLine, ScenarioRoute, ScenarioStation } from '../types'
import { networkSchematicLayout } from './networkSchematic'
import { networkEdgeAvoidsStops, networkSegmentCircleDistance, networkSegmentIntersectsRect } from './networkSchematicRouting'

const stop = (id: string, longitude: number, t: number): ScenarioStation => ({ id, name: id, coordinate: [longitude, 37], along: { segment: 0, t } })
const regression: ScenarioRoute[] = [
  { id: 'a', name: 'A 노선', color: '#ff1100', geometry: { type: 'LineString', coordinates: [[127, 37], [127.04, 37]] }, stations: [stop('A1', 127, 0), stop('A2', 127.04, 1)] },
  { id: 'b', name: 'B 노선', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127.02, 37], [127.03, 37]] }, stations: [stop('B1', 127.02, 0), stop('B2', 127.03, 1)] },
]
const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size

describe('network schematic paths avoid unrelated stops', () => {
  it('uses a direct north-south link and side-aligned names when clear, preserving geographic direction', () => {
    const vertical: ScenarioRoute = { id: 'v', name: '남북선', color: '#004a85', geometry: { type: 'LineString', coordinates: [[127, 37.1], [127, 37]] }, stations: [
      { id: 'north', name: '북쪽', coordinate: [127, 37.1], along: { segment: 0, t: 0 } },
      { id: 'south', name: '남쪽', coordinate: [127, 37], along: { segment: 0, t: 1 } },
    ] }
    const diagram = networkSchematicLayout([vertical], baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    const north = diagram.nodes.find(node => node.name === '북쪽')!, south = diagram.nodes.find(node => node.name === '남쪽')!
    expect(north.y).toBeLessThan(south.y)
    expect(north.labelSide).toBe('right')
    expect(south.labelSide).toBe('right')
    expect(diagram.edges[0].kind).toBe('direct')
    expect(diagram.edges[0].points).toHaveLength(2)
    expect(diagram.edges[0].color).toBe('#004a85')
  })

  it('prefers a compact 45-degree detour to a box-shaped channel when an independent station blocks a straight link', () => {
    const diagram = networkSchematicLayout(regression, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    const edge = diagram.edges.find(item => item.routeId === 'a')!
    expect(edge.kind).toBe('simple')
    expect(edge.points.slice(1).some((point, index) => {
      const previous = edge.points[index]
      return Math.abs(point.x - previous.x) > 1e-7 && Math.abs(Math.abs(point.x - previous.x) - Math.abs(point.y - previous.y)) < 1e-7
    })).toBe(true)
    expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
  })

  it('routes around the review reproduction instead of drawing A1–A2 through independent B1', () => {
    const diagram = networkSchematicLayout(regression, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    const a1 = diagram.nodes.find(node => node.name === 'A1')!, a2 = diagram.nodes.find(node => node.name === 'A2')!
    const b1 = diagram.nodes.find(node => node.name === 'B1')!
    // 원래의 직선 렌더링이 이 독립 역 중심을 통과했다는 재현 조건을 유지한다.
    expect(networkSegmentCircleDistance(a1, a2, b1)).toBeLessThan(.001)
    const edge = diagram.edges.find(item => item.routeId === 'a')!
    expect(edge.points.length).toBeGreaterThan(2)
    expect(edge.points[0]).toEqual({ x: a1.x, y: a1.y })
    expect(edge.points.at(-1)).toEqual({ x: a2.x, y: a2.y })
    for (let index = 1; index < edge.points.length; index++) {
      expect(networkSegmentCircleDistance(edge.points[index - 1], edge.points[index], b1)).toBeGreaterThan(diagram.radius + edge.lineWidth / 2 + 2)
    }
    expect(diagram.nodes.every(node => node.routeIds.length === 1)).toBe(true)
  })

  it('avoids every station label and baseline transfer badge, including its own endpoint labels', () => {
    const routes = structuredClone(regression)
    routes[0].stations[0].connectsToStationId = 'existing'
    routes[1].stations[0].connectsToStationId = 'existing'
    const lines = ['가나다 환승 노선', '라마바 환승 노선', '사아자 환승 노선'].map((name, index) => ({ id: `line${index}`, name, status: 'operating' } as RailLine))
    const data = { lines, stations: [{ id: 'existing', name: '기존역', lineIds: lines.map(line => line.id), coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }] }
    const diagram = networkSchematicLayout(routes, data, { x: 40, y: 180, width: 1120, height: 700 }, 17, measure)
    expect(diagram.nodes.flatMap(node => node.badges)).toHaveLength(6)
    for (const edge of diagram.edges) {
      for (let index = 1; index < edge.points.length; index++) {
        const a = edge.points[index - 1], b = edge.points[index]
        const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y)
        expect(dx < 1e-7 || dy < 1e-7 || Math.abs(dx - dy) < 1e-7).toBe(true)
        for (const node of diagram.nodes) {
          expect(networkSegmentIntersectsRect(a, b, node.label, edge.lineWidth / 2)).toBe(false)
          node.badges.forEach(badge => expect(networkSegmentIntersectsRect(a, b, badge.box, edge.lineWidth / 2)).toBe(false))
        }
      }
      expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
    }
  })

  it('draws shared legs in distinct color lanes even when the two routes traverse them in opposite directions', () => {
    const routes = structuredClone(regression)
    routes[0].stations[0].interchangeId = 'west'
    routes[0].stations[1].interchangeId = 'east'
    routes[1].stations = [{ ...routes[0].stations[1], id: 'B1', along: { segment: 0, t: 0 } }, { ...routes[0].stations[0], id: 'B2', along: { segment: 0, t: 1 } }]
    const diagram = networkSchematicLayout(routes, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    expect(diagram.nodes).toHaveLength(2)
    const [red, blue] = diagram.edges
    expect(red.color).toBe('#ff1100')
    expect(blue.color).toBe('#0011ff')
    expect(red.points[0]).toEqual(blue.points.at(-1))
    expect(red.points.at(-1)).toEqual(blue.points[0])
    const redLeg = red.points.slice(1, -1), blueLeg = blue.points.slice(1, -1).reverse()
    expect(redLeg).not.toEqual(blueLeg)
    expect(Math.abs(redLeg[0].y - blueLeg[0].y)).toBeGreaterThan(red.lineWidth)
    expect(red.points.every(point => point.x >= red.lineWidth / 2 && point.y >= red.lineWidth / 2 && point.x <= 900 - red.lineWidth / 2 && point.y <= 400 - red.lineWidth / 2)).toBe(true)
    expect(blue.points.every(point => point.x >= blue.lineWidth / 2 && point.y >= blue.lineWidth / 2 && point.x <= 900 - blue.lineWidth / 2 && point.y <= 400 - blue.lineWidth / 2)).toBe(true)
  })
})
