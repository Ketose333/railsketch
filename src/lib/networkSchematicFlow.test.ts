import { describe, expect, it } from 'vitest'
import type { ScenarioRoute, ScenarioStation } from '../types'
import { networkSchematicLayout, type NetworkSchematicLayout } from './networkSchematic'
import { networkEdgeAvoidsStops, networkSegmentIntersectsRect } from './networkSchematicRouting'
import type { Rect } from './routeImage'

const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size * .7
const area = { x: 36, y: 173, width: 1128, height: 409 }
function downtown(): ScenarioRoute[] {
  const stops = (coordinates: [number, number][], route: string, hubIndex: number): ScenarioStation[] => coordinates.map((coordinate, index) => ({ id: `${route}-${index}`, name: `${route} ${index}`, coordinate, along: { segment: index < coordinates.length - 1 ? index : index - 1, t: index < coordinates.length - 1 ? 0 : 1 }, ...(index === hubIndex && { interchangeId: 'junction' }) }))
  const northSouth: [number, number][] = [[126.97657, 37.57153], [126.97657, 37.56751], [126.97657, 37.56343], [126.97125, 37.5573]]
  const westEast: [number, number][] = [[126.96657, 37.56584], [126.97657, 37.56343], [126.98254, 37.56595]]
  return [
    { id: 'north-south', name: '남북 연결선', color: '#004A85', geometry: { type: 'LineString', coordinates: northSouth }, stations: stops(northSouth, '세로역', 2) },
    { id: 'west-east', name: '동서 연결선', color: '#D9485F', geometry: { type: 'LineString', coordinates: westEast }, stations: stops(westEast, '가로역', 1) },
  ]
}
function clearScene(diagram: NetworkSchematicLayout, bounds: Rect) {
  const boxes = diagram.nodes.flatMap(node => [node.label, ...node.badges.map(badge => badge.box)])
  boxes.forEach((box, index) => {
    expect(box.x).toBeGreaterThanOrEqual(bounds.x)
    expect(box.y).toBeGreaterThanOrEqual(bounds.y)
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width)
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height)
    boxes.slice(index + 1).forEach(other => expect(box.x < other.x + other.width && other.x < box.x + box.width && box.y < other.y + other.height && other.y < box.y + box.height).toBe(false))
  })
  for (const edge of diagram.edges) {
    expect(networkEdgeAvoidsStops(edge.points, edge.sourceId, edge.targetId, diagram.nodes, diagram.radius, edge.lineWidth / 2 + 1)).toBe(true)
    for (let index = 1; index < edge.points.length; index++) boxes.forEach(box => expect(networkSegmentIntersectsRect(edge.points[index - 1], edge.points[index], box, edge.lineWidth / 2)).toBe(false))
  }
}

describe('route-first network schematic embedding', () => {
  it('straightens whole route sequences into one simple cross without doubling back or endpoint fans', () => {
    const input = downtown(), original = JSON.stringify(input)
    const diagram = networkSchematicLayout(input, baseline, area, 19, measure)
    const vertical = diagram.paths.find(path => path.id === 'north-south')!.nodeIds.map(id => diagram.nodes.find(node => node.id === id)!)
    const horizontal = diagram.paths.find(path => path.id === 'west-east')!.nodeIds.map(id => diagram.nodes.find(node => node.id === id)!)
    expect(new Set(vertical.map(node => node.x)).size).toBe(1)
    expect(new Set(horizontal.map(node => node.y)).size).toBe(1)
    expect(vertical.slice(1).every((node, index) => node.y > vertical[index].y)).toBe(true)
    expect(horizontal.slice(1).every((node, index) => node.x > horizontal[index].x)).toBe(true)
    expect(vertical[2]).toBe(horizontal[1])
    expect(diagram.edges).toHaveLength(5)
    expect(diagram.edges.every(edge => edge.kind === 'direct' && edge.points.length === 2)).toBe(true)
    expect(diagram.edges.map(edge => edge.color)).toEqual(['#004A85', '#004A85', '#004A85', '#D9485F', '#D9485F'])
    clearScene(diagram, area)
    expect(JSON.stringify(input)).toBe(original)
  })
  it('applies the same general rule after renaming, moving, scaling and reversing the fixture routes', () => {
    const input = downtown().map((route, routeIndex) => ({ ...route, id: `arbitrary-${routeIndex}`, name: `임의노선 ${routeIndex}`, geometry: { ...route.geometry, coordinates: route.geometry.coordinates.slice().reverse().map(([x, y]): [number, number] => [128 + (x - 126) * 2, 38 + (y - 37) * 2]) }, stations: route.stations.slice().reverse().map((station, index, all) => ({ ...station, id: `random-${routeIndex}-${index}`, name: `변경역 ${routeIndex}-${index}`, coordinate: [128 + (station.coordinate[0] - 126) * 2, 38 + (station.coordinate[1] - 37) * 2] as [number, number], along: { segment: index < all.length - 1 ? index : index - 1, t: index < all.length - 1 ? 0 : 1 } })) })).reverse()
    const diagram = networkSchematicLayout(input, baseline, area, 19, measure)
    expect(diagram.edges.every(edge => edge.points.length === 2)).toBe(true)
    for (const path of diagram.paths) {
      const stops = path.nodeIds.map(id => diagram.nodes.find(node => node.id === id)!)
      if (path.id === 'arbitrary-0') expect(stops.slice(1).every((node, index) => node.y < stops[index].y)).toBe(true)
      else expect(stops.slice(1).every((node, index) => node.x < stops[index].x)).toBe(true)
    }
    clearScene(diagram, area)
  })
  it('keeps explicit shared and opposite-direction services visible as separate color lanes', () => {
    const route = downtown()[0]
    route.stations.forEach((station, index) => { station.interchangeId = `shared-${index}` })
    const reverse: ScenarioRoute = { ...structuredClone(route), id: 'reverse', color: '#ff3300', geometry: { ...route.geometry, coordinates: route.geometry.coordinates.slice().reverse() }, stations: route.stations.slice().reverse().map((station, index, all) => ({ ...station, id: `reverse-${index}`, along: { segment: index < all.length - 1 ? index : index - 1, t: index < all.length - 1 ? 0 : 1 } })) }
    const diagram = networkSchematicLayout([route, reverse], baseline, { x: 0, y: 0, width: 1200, height: 900 }, 19, measure)
    expect(diagram.nodes).toHaveLength(4)
    expect(diagram.edges).toHaveLength(6)
    const outgoing = diagram.edges.find(edge => edge.routeId === route.id)!, incoming = diagram.edges.find(edge => edge.routeId === reverse.id && edge.sourceId === outgoing.targetId && edge.targetId === outgoing.sourceId)!
    expect(outgoing.points[0]).toEqual(incoming.points.at(-1))
    expect(outgoing.points.at(-1)).toEqual(incoming.points[0])
    expect(outgoing.points).not.toEqual(incoming.points.slice().reverse())
    clearScene(diagram, { x: 0, y: 0, width: 1200, height: 900 })
  })
  it('falls back safely for a return journey that cannot have a monotonic straight track', () => {
    const input = downtown()[1]
    input.stations[0].interchangeId = 'return'
    input.geometry.coordinates.push([...input.geometry.coordinates[0]])
    input.stations.push({ ...input.stations[0], id: 'return-again', along: { segment: 2, t: 1 } })
    const diagram = networkSchematicLayout([input], baseline, { x: 0, y: 0, width: 1200, height: 800 }, 19, measure)
    expect(diagram.nodes).toHaveLength(3)
    expect(diagram.edges).toHaveLength(3)
    expect(diagram.paths[0].nodeIds[0]).toBe(diagram.paths[0].nodeIds.at(-1))
    clearScene(diagram, { x: 0, y: 0, width: 1200, height: 800 })
  })
})
