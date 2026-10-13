import { describe, expect, it } from 'vitest'
import type { Scenario, ScenarioRoute, ScenarioStation } from '../types'
import { cardLayout, cardLegendLayout, exportScopeBlockReason, exportScopeBounds, exportScopeRoutes, type Rect } from './routeImage'
import { scenarioLineFeatures, scenarioPointFeatures } from './mapFeatures'
import { networkSchematicLayout, networkTopology } from './networkSchematic'

const stop = (id: string, coordinate: [number, number], t: number, interchangeId?: string): ScenarioStation => ({ id, name: id, coordinate, along: { segment: 0, t }, ...(interchangeId ? { interchangeId } : {}) })
const routes: ScenarioRoute[] = [
  { id: 'west-east', name: '동서선', color: '#ff0011', geometry: { type: 'LineString', coordinates: [[126, 37], [128, 37]] }, stations: [stop('서쪽', [126, 37], 0), stop('중앙', [127, 37], .5, 'hub'), stop('동쪽', [128, 37], 1)] },
  { id: 'north-south', name: '남북선', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127, 38], [127, 36]] }, stations: [stop('북쪽', [127, 38], 0), stop('중앙', [127, 37], .5, 'hub'), stop('남쪽', [127, 36], 1)] },
]
const scenario: Scenario = { schemaVersion: 1, id: 'network', name: '전 노선', dataVersion: '1', updatedAt: '', routes }
const baseline = { stations: [], lines: [] }
const measure = (text: string, size: number) => [...text].length * size
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('whole-network export scope', () => {
  it('fits all route geometry and off-line stops, while the selected scope contains only its own colored line', () => {
    const input = structuredClone(scenario)
    input.routes[1].stations.push({ id: 'outside', name: '선 밖 역', coordinate: [129, 35] })
    const before = JSON.stringify(input)
    expect(exportScopeBounds(input)).toEqual([126, 37, 128, 37])
    expect(exportScopeBounds(input, 'network')).toEqual([126, 35, 129, 38])
    const selected = { ...input, routes: exportScopeRoutes(input) }
    expect(scenarioLineFeatures(selected).features.map(item => item.properties?.color)).toEqual(['#ff0011'])
    const complete = { ...input, routes: exportScopeRoutes(input, 'network') }
    expect(scenarioLineFeatures(complete).features.map(item => item.properties?.color)).toEqual(['#ff0011', '#0011ff'])
    expect(scenarioPointFeatures(selected).features.filter(item => item.properties?.kind === 'station')).toHaveLength(3)
    expect(JSON.stringify(input)).toBe(before)
  })

  it('permits a valid network when its first route is empty and reports a useful failure for no usable line', () => {
    const input = structuredClone(scenario)
    input.routes.unshift({ id: 'empty', name: '빈 노선', geometry: { type: 'LineString', coordinates: [] }, stations: [] })
    expect(exportScopeBlockReason(input)).toContain('노선을 먼저')
    expect(exportScopeBlockReason(input, 'network')).toBeNull()
    expect(exportScopeBlockReason(input, 'network', 'schematic')).toBeNull()
    expect(exportScopeRoutes(input, 'network')).toHaveLength(2)
    expect(exportScopeBlockReason({ routes: input.routes.slice(0, 1) }, 'network')).toContain('그려진 노선')
    expect(exportScopeBlockReason({ routes: input.routes.slice(0, 1) }, 'network', 'schematic')).toContain('정차역이 2개 이상')
  })

  it('keeps every name and color in a wrapping legend and reserves space above the image', () => {
    const items = Array.from({ length: 5 }, (_unused, index) => ({ id: String(index), name: `시험 ${index}호선`, color: '#123456' }))
    const legend = cardLegendLayout(items, 300, 16, text => measure(text, 16))
    expect(legend.rows).toBeGreaterThan(1)
    expect(legend.items.map(item => [item.name, item.color])).toEqual(items.map(item => [item.name, item.color]))
    expect(legend.items.every(item => item.x + item.width <= 300)).toBe(true)
    const plain = cardLayout(1200, 675), withLegend = cardLayout(1200, 675, legend.rows)
    expect(withLegend.map.y).toBeGreaterThan(plain.map.y)
    expect(withLegend.bottom.y).toBe(plain.bottom.y)
    expect(() => cardLegendLayout([{ id: 'long', name: '가'.repeat(100), color: '#fff' }], 300, 16, text => measure(text, 16))).toThrow(/노선 이름/)
  })
})

describe('shared network schematic topology', () => {
  it('joins both routes to one explicit interchange node, retaining saved order and colors without mutation', () => {
    const before = JSON.stringify(routes)
    const graph = networkTopology(routes)
    expect(graph.nodes).toHaveLength(5)
    const interchange = graph.nodes.find(node => node.id === 'interchange:hub')!
    expect(interchange.routeIds).toEqual(['west-east', 'north-south'])
    expect(graph.paths.map(path => path.nodeIds[1])).toEqual(['interchange:hub', 'interchange:hub'])
    expect(graph.paths.map(path => path.color)).toEqual(['#ff0011', '#0011ff'])
    expect(JSON.stringify(routes)).toBe(before)
  })

  it('never infers a transfer from equal names, coordinates or a baseline connection', () => {
    const input = structuredClone(routes)
    input.forEach(route => { delete route.stations[1].interchangeId; route.stations[1].connectsToStationId = 'same-existing' })
    const graph = networkTopology(input)
    expect(graph.nodes).toHaveLength(6)
    expect(graph.nodes.every(node => node.routeIds.length === 1)).toBe(true)
    expect(graph.paths[0].nodeIds[1]).not.toBe(graph.paths[1].nodeIds[1])
    const diagram = networkSchematicLayout(input.map(route => ({ ...route, stations: route.stations.map(station => ({ ...station, connectsToStationId: undefined })) })), baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    const sameNamed = diagram.nodes.filter(node => node.name === '중앙')
    expect(sameNamed[0].x !== sameNamed[1].x || sameNamed[0].y !== sameNamed[1].y).toBe(true)
  })

  it('omits off-line stops and insufficient-stop routes, with counts for the export notice', () => {
    const input = structuredClone(routes)
    input[0].stations.push({ id: 'off', name: '선 밖', coordinate: [126, 39] })
    input.push({ id: 'unfinished', name: '작성 중', geometry: { type: 'LineString', coordinates: [] }, stations: [stop('단독', [125, 37], 0)] })
    const graph = networkTopology(input)
    expect(graph.paths).toHaveLength(2)
    expect(graph.nodes).toHaveLength(5)
    expect(graph.excludedStations).toBe(1)
    expect(graph.excludedRoutes).toBe(1)
    expect(graph.nodes.some(node => ['off', '단독'].includes(node.name))).toBe(false)
  })

  it('keeps all station labels in distinct reserved boxes inside the card and shares the interchange position', () => {
    const area = { x: 40, y: 160, width: 1120, height: 430 }
    const diagram = networkSchematicLayout(routes, baseline, area, 17, measure)
    expect(diagram.nodes).toHaveLength(5)
    diagram.nodes.forEach((node, index) => {
      expect(node.label.x).toBeGreaterThanOrEqual(area.x)
      expect(node.label.y).toBeGreaterThanOrEqual(area.y)
      expect(node.label.x + node.label.width).toBeLessThanOrEqual(area.x + area.width)
      expect(node.label.y + node.label.height).toBeLessThanOrEqual(area.y + area.height)
      diagram.nodes.slice(index + 1).forEach(other => expect(overlaps(node.label, other.label)).toBe(false))
    })
    expect(diagram.nodes.filter(node => node.id === diagram.paths[0].nodeIds[1])).toHaveLength(1)
  })

  it('rejects unreadable networks and long labels with actionable messages', () => {
    const input = structuredClone(routes)
    input[0].stations[0].name = '매우긴역명'.repeat(100)
    expect(() => networkSchematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 400 }, 16, measure)).toThrow(/역명이 너무 길어/)
    const crowded = Array.from({ length: 20 }, (_unused, index): ScenarioRoute => ({ id: `r${index}`, name: `노선${index}`, geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [stop(`역${index}가`, [127, 37], 0), stop(`역${index}나`, [128, 38], 1)] }))
    expect(() => networkSchematicLayout(crowded, baseline, { x: 0, y: 0, width: 200, height: 80 }, 16, measure)).toThrow(/고해상도|다른 이미지/)
  })
})
