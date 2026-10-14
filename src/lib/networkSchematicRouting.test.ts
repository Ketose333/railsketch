import { describe, expect, it } from 'vitest'
import type { RailLine, ScenarioRoute, ScenarioStation } from '../types'
import { networkSchematicLayout, type NetworkSchematicLayout } from './networkSchematic'
import { networkEdgeAvoidsStops, networkSegmentCircleDistance, networkSegmentIntersectsRect, routeNetworkEdges } from './networkSchematicRouting'
import { schematicAreas } from './schematicLayout'

const stop = (id: string, longitude: number, t: number): ScenarioStation => ({ id, name: id, coordinate: [longitude, 37], along: { segment: 0, t } })
const regression: ScenarioRoute[] = [
  { id: 'a', name: 'A 노선', color: '#ff1100', geometry: { type: 'LineString', coordinates: [[127, 37], [127.04, 37]] }, stations: [stop('A1', 127, 0), stop('A2', 127.04, 1)] },
  { id: 'b', name: 'B 노선', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127.02, 37], [127.03, 37]] }, stations: [stop('B1', 127.02, 0), stop('B2', 127.03, 1)] },
]
const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size

/** 원에 가려진 hook을 통과시키지 않고 실제 원 바깥에 처음 보이는 선분을 검사한다. */
function expectVisibleCenterAccess(diagram: NetworkSchematicLayout) {
  const nodes = new Map(diagram.nodes.map(node => [node.id, node]))
  for (const edge of diagram.edges) {
    for (const [id, points] of [[edge.sourceId, edge.points], [edge.targetId, edge.points.slice().reverse()]] as const) {
      const node = nodes.get(id)!
      const linked = node.routeIds.length > 1 || node.stations.some(station => station.connectsToStationId)
      const radius = linked ? diagram.radius + Math.max(2, diagram.radius * .2) : diagram.normalRadius
      const visible = points.findIndex(point => Math.hypot(point.x - node.x, point.y - node.y) > radius + edge.lineWidth / 2 + 2)
      expect(visible).toBeGreaterThan(0)
      expect(networkSegmentCircleDistance(points[visible - 1], points[visible], node)).toBeLessThan(1e-7)
    }
  }
}

describe('network schematic paths avoid unrelated stops', () => {
  it('keeps both independent horizontal lines centered on their own station circles without hidden vertical hooks', () => {
    const input: ScenarioRoute[] = [
      { id: 'blue', name: '위쪽', color: '#004A85', geometry: { type: 'LineString', coordinates: [[127, 38], [128, 38]] }, stations: [
        { id: 'a', name: 'A', coordinate: [127, 38], along: { segment: 0, t: 0 } }, { id: 'b', name: 'B', coordinate: [128, 38], along: { segment: 0, t: 1 } },
      ] },
      { id: 'red', name: '아래쪽', color: '#D9485F', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 37]] }, stations: [
        { id: 'c', name: 'C', coordinate: [127, 37], along: { segment: 0, t: 0 } }, { id: 'd', name: 'D', coordinate: [128, 37], along: { segment: 0, t: 1 } },
      ] },
    ]
    const before = JSON.stringify(input)
    const diagram = networkSchematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    expect(diagram.edges.map(edge => edge.color)).toEqual(['#004A85', '#D9485F'])
    for (const edge of diagram.edges) {
      expect(edge.points).toHaveLength(2)
      const source = diagram.nodes.find(node => node.id === edge.sourceId)!, target = diagram.nodes.find(node => node.id === edge.targetId)!
      expect(edge.points).toEqual([{ x: source.x, y: source.y }, { x: target.x, y: target.y }])
      expect(edge.points[0].y).toBe(edge.points[1].y)
    }
    expectVisibleCenterAccess(diagram)
    expect(JSON.stringify(input)).toBe(before)
  })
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
    expectVisibleCenterAccess(diagram)
  })

  it('prefers a compact 45-degree detour to a box-shaped channel when an independent station blocks a straight link', () => {
    const diagram = networkSchematicLayout(regression, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    // Exercise the router with an actual blocked corridor. The new node layout
    // normally gives independent services their own tracks before any detour.
    const targetY = diagram.nodes.find(node => node.name === 'A1')!.y
    for (const node of diagram.nodes.filter(node => node.name.startsWith('B'))) {
      node.y = targetY; node.label.y = targetY + 40; node.cell.y = diagram.nodes[0].cell.y
    }
    diagram.edges = routeNetworkEdges(diagram.nodes, diagram.paths, { area: schematicAreas({ x: 0, y: 0, width: 900, height: 400 }, 16).content, columns: 4, rows: 2, inset: 30 }, diagram.radius, 16 * .28)
    const edge = diagram.edges.find(item => item.routeId === 'a')!
    expect(edge.kind).toBe('simple')
    expect(edge.points.slice(1).some((point, index) => {
      const previous = edge.points[index]
      return Math.abs(point.x - previous.x) > 1e-7 && Math.abs(Math.abs(point.x - previous.x) - Math.abs(point.y - previous.y)) < 1e-7
    })).toBe(true)
    expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
  })

  it('gives independent overlapping geographic lines distinct tracks without an unnecessary detour', () => {
    const diagram = networkSchematicLayout(regression, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    const a1 = diagram.nodes.find(node => node.name === 'A1')!, a2 = diagram.nodes.find(node => node.name === 'A2')!
    const b1 = diagram.nodes.find(node => node.name === 'B1')!
    expect(networkSegmentCircleDistance(a1, a2, b1)).toBeGreaterThan(diagram.radius * 2)
    const edge = diagram.edges.find(item => item.routeId === 'a')!
    expect(edge.points).toHaveLength(2)
    expect(edge.points[0]).toEqual({ x: a1.x, y: a1.y })
    expect(edge.points.at(-1)).toEqual({ x: a2.x, y: a2.y })
    for (let index = 1; index < edge.points.length; index++) {
      expect(networkSegmentCircleDistance(edge.points[index - 1], edge.points[index], b1)).toBeGreaterThan(diagram.radius + edge.lineWidth / 2 + 2)
    }
    expect(diagram.nodes.every(node => node.routeIds.length === 1)).toBe(true)
    expectVisibleCenterAccess(diagram)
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
    const midX = (red.points[0].x + red.points.at(-1)!.x) / 2
    const middleY = (points: typeof red.points) => points.slice(1).map((point, index) => ({ a: points[index], b: point })).find(({ a, b }) => Math.abs(a.y - b.y) < 1e-7 && midX > Math.min(a.x, b.x) && midX < Math.max(a.x, b.x))!.a.y
    expect(Math.abs(middleY(red.points) - middleY(blue.points))).toBeGreaterThan(red.lineWidth)
    expectVisibleCenterAccess(diagram)
    expect(red.points.every(point => point.x >= red.lineWidth / 2 && point.y >= red.lineWidth / 2 && point.x <= 900 - red.lineWidth / 2 && point.y <= 400 - red.lineWidth / 2)).toBe(true)
    expect(blue.points.every(point => point.x >= blue.lineWidth / 2 && point.y >= blue.lineWidth / 2 && point.x <= 900 - blue.lineWidth / 2 && point.y <= 400 - blue.lineWidth / 2)).toBe(true)
  })

  it('keeps the whole north-south and west-east route flows straight at a shared downtown junction', () => {
    const city = [126.97657, 37.56343] as [number, number]
    const shared = (id: string, segment: number, t: number): ScenarioStation => ({ id, name: '시청', coordinate: city, interchangeId: 'city', along: { segment, t } })
    const routes: ScenarioRoute[] = [
      { id: 'blue', name: '광화문 연결선', color: '#004A85', geometry: { type: 'LineString', coordinates: [[126.97657, 37.57153], [126.97657, 37.56751], city, [126.97125, 37.5573]] }, stations: [
        { id: 'g', name: '광화문', coordinate: [126.97657, 37.57153], along: { segment: 0, t: 0 } },
        { id: 'd', name: '덕수궁', coordinate: [126.97657, 37.56751], along: { segment: 1, t: 0 } },
        shared('c', 1, 1), { id: 's', name: '서울역', coordinate: [126.97125, 37.5573], along: { segment: 2, t: 1 } },
      ] },
      { id: 'red', name: '서대문 연결선', color: '#D9485F', geometry: { type: 'LineString', coordinates: [[126.96657, 37.56584], city, [126.98254, 37.56595]] }, stations: [
        { id: 'w', name: '서대문 연결 정거장', coordinate: [126.96657, 37.56584], along: { segment: 0, t: 0 } },
        shared('c2', 0, 1), { id: 'e', name: '을지로입구', coordinate: [126.98254, 37.56595], along: { segment: 1, t: 1 } },
      ] },
    ]
    const before = JSON.stringify(routes)
    const diagram = networkSchematicLayout(routes, baseline, { x: 36, y: 173, width: 1128, height: 409 }, 19, (text, size) => [...text].length * size * .7)
    expectVisibleCenterAccess(diagram)
    const cityNode = diagram.nodes.find(node => node.name === '시청')!, seoulNode = diagram.nodes.find(node => node.name === '서울역')!
    const blue = diagram.edges.find(edge => edge.routeId === 'blue' && [edge.sourceId, edge.targetId].includes(seoulNode.id))!
    const red = diagram.edges.find(edge => edge.routeId === 'red' && [edge.sourceId, edge.targetId].includes(cityNode.id) && [edge.sourceId, edge.targetId].some(id => diagram.nodes.find(node => node.id === id)?.name.startsWith('서대문')))!
    expect(blue.points).toHaveLength(2)
    expect(blue.points[0].x).toBe(blue.points[1].x)
    expect(red.points).toHaveLength(2)
    expect(red.points[0].y).toBe(red.points[1].y)
    const northSouth = diagram.paths[0].nodeIds.map(id => diagram.nodes.find(node => node.id === id)!)
    const westEast = diagram.paths[1].nodeIds.map(id => diagram.nodes.find(node => node.id === id)!)
    expect(new Set(northSouth.map(node => node.x)).size).toBe(1)
    expect(northSouth.slice(1).every((node, index) => node.y > northSouth[index].y)).toBe(true)
    expect(new Set(westEast.map(node => node.y)).size).toBe(1)
    expect(westEast.slice(1).every((node, index) => node.x > westEast[index].x)).toBe(true)
    expect(diagram.edges.every(edge => edge.kind === 'direct' && edge.points.length === 2)).toBe(true)
    expect(blue.sourceId === red.sourceId && blue.targetId === red.targetId).toBe(false)
    for (const edge of diagram.edges) {
      expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
      for (let index = 1; index < edge.points.length; index++) {
        const a = edge.points[index - 1], b = edge.points[index], dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y)
        expect(dx < 1e-7 || dy < 1e-7 || Math.abs(dx - dy) < 1e-7).toBe(true)
      }
    }
    expect(JSON.stringify(routes)).toBe(before)
  })

  it('keeps return journeys centered instead of treating a second pass of the same route as another color lane', () => {
    const input = structuredClone(regression[0])
    input.stations[0].interchangeId = 'start'
    input.geometry.coordinates.push([...input.geometry.coordinates[0]])
    input.stations.push({ ...input.stations[0], id: 'return', along: { segment: 1, t: 1 } })
    const diagram = networkSchematicLayout([input], baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)
    expect(diagram.edges).toHaveLength(2)
    expect(diagram.edges[0].points).toEqual(diagram.edges[1].points.slice().reverse())
    expect(diagram.edges[0].points).toHaveLength(2)
    expectVisibleCenterAccess(diagram)
  })
})
