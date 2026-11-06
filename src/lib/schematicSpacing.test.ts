import { describe, expect, it } from 'vitest'
import type { RailLine, ScenarioRoute } from '../types'
import { schematicLayout } from './schematicLayout'
import { schematicAreas } from './diagramGrammar'
import { networkSchematicArtworkBounds, networkSchematicLayout } from './networkSchematic'
import { centerSingleSchematic, schematicSpacing, singleSchematicArtworkBounds, singleStationExtent } from './schematicSpacing'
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
    const diagram = schematicLayout(input, linkedData, frame, 19, measure)
    const gaps = diagram.stops.map(stop => stop.label.x - stop.x)
    expect(new Set(gaps).size).toBe(1)
    for (const stop of diagram.stops) {
      const linked = !!stop.station.connectsToStationId || !!stop.station.interchangeId
      expect(stop.label.x - stop.x).toBeGreaterThan(singleStationExtent(linked ? diagram.transferRadius : diagram.radius, linked))
      expect(stop.label.y + stop.label.height / 2).toBeCloseTo(stop.y, 10)
    }
    balanced(singleSchematicArtworkBounds(diagram), schematicAreas(frame, 19).content)
  })
  it('keeps every network name beside its own painted symbol and nearer to it than to any other station', () => {
    const input = network(); input[0].stations[0].connectsToStationId = 'baseline'
    const diagram = networkSchematicLayout(input, linkedData, { ...frame, height: 700 }, 19, measure)
    const gapTo = (node: { x: number; y: number }, box: Rect) => Math.hypot(Math.max(box.x - node.x, node.x - box.x - box.width, 0), Math.max(box.y - node.y, node.y - box.y - box.height, 0))
    for (const node of diagram.nodes) {
      const own = gapTo(node, node.label)
      expect(own).toBeGreaterThanOrEqual(singleStationExtent(node.symbolRadius, node.linked) - 1e-7)
      expect(own).toBeLessThanOrEqual(diagram.fontSize * 2.6)
      for (const other of diagram.nodes) if (other !== node) expect(gapTo(other, node.label)).toBeGreaterThan(own)
    }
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
      if (diagram.columns > 1) expect(diagram.path.length).toBe(2 + (diagram.columns - 1) * 2)
    }
    const input = network(), saved = JSON.stringify(input), diagram = networkSchematicLayout(input, baseline, area, size, measure)
    balanced(networkSchematicArtworkBounds(diagram), content)
    expect(JSON.stringify(input)).toBe(saved)
  })
  it('centers single-route artwork by one rigid translation while keeping sizes and geometry intact', () => {
    const single = schematicLayout(route(13), baseline, frame, 19, measure)
    const centeredSingle = centerSingleSchematic(single, schematicAreas(frame, 19).content)
    centeredSingle.path.forEach((point, index) => { expect(point.x).toBeCloseTo(single.path[index].x, 8); expect(point.y).toBeCloseTo(single.path[index].y, 8) })
    expect(centeredSingle.terminals.map(item => item.radius)).toEqual(single.terminals.map(item => item.radius))
  })
})
