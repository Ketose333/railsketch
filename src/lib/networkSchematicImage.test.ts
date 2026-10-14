import { describe, expect, it } from 'vitest'
import type { ScenarioRoute } from '../types'
import { cardLayout, cardLegendLayout, type CardInfo } from './routeImage'
import { networkSchematicLayout } from './networkSchematic'
import { drawNetworkSchematicCard } from './networkSchematicImage'
import { networkSegmentCircleDistance } from './networkSchematicRouting'
import { schematicRouteCasing, SCHEMATIC_ATTRIBUTION } from './schematicImage'
import { stationTextPosition } from './textLayout'

function recorder() {
  const texts: string[] = [], strokes: string[] = [], arcs: [number, number, number][] = []
  const textPositions: { text: string; x: number; y: number }[] = []
  const paths: { color: string; points: { x: number; y: number }[]; lineWidth: number }[] = []
  let points: { x: number; y: number }[] = []
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '10px sans-serif', textBaseline: 'alphabetic', textAlign: 'left', lineWidth: 1, lineJoin: 'round', lineCap: 'round',
    fillRect() {}, save() {}, restore() {}, clip() {}, fill() {}, roundRect() {}, drawImage() {}, setLineDash() {}, strokeText() {},
    beginPath() { points = [] },
    moveTo(x: number, y: number) { points.push({ x, y }) },
    lineTo(x: number, y: number) { points.push({ x, y }) },
    stroke() { strokes.push(ctx.strokeStyle); if (points.length) paths.push({ color: ctx.strokeStyle, points: points.slice(), lineWidth: ctx.lineWidth }) },
    arc(x: number, y: number, radius: number) { arcs.push([x, y, radius]) },
    measureText(text: string) { return { width: [...text].length * 12 } as TextMetrics },
    fillText(text: string, x: number, y: number) { texts.push(text); textPositions.push({ text, x, y }) },
  }
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts, textPositions, strokes, arcs, paths }
}

describe('whole network schematic PNG rendering', () => {
  it('draws independent horizontal lines through the station-circle centers without hidden perpendicular endpoint hooks', () => {
    const routes: ScenarioRoute[] = [
      { id: 'upper', name: '위쪽', color: '#ff1100', geometry: { type: 'LineString', coordinates: [[126, 38], [128, 38]] }, stations: [
        { id: 'u1', name: '서북', coordinate: [126, 38], along: { segment: 0, t: 0 } },
        { id: 'u2', name: '동북', coordinate: [128, 38], along: { segment: 0, t: 1 } },
      ] },
      { id: 'lower', name: '아래쪽', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[126, 37], [128, 37]] }, stations: [
        { id: 'l1', name: '서남', coordinate: [126, 37], along: { segment: 0, t: 0 } },
        { id: 'l2', name: '동남', coordinate: [128, 37], along: { segment: 0, t: 1 } },
      ] },
    ]
    const card = cardLayout(1200, 675, 0, false)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const { ctx, paths, arcs } = recorder()
    drawNetworkSchematicCard(ctx, card, { routeName: '전체 가상망', color: routes[0].color!, stationCount: 4, lengthKm: 0 }, 'dark', graph, [])
    for (const edge of graph.edges) {
      const source = graph.nodes.find(node => node.id === edge.sourceId)!
      const target = graph.nodes.find(node => node.id === edge.targetId)!
      const rendered = paths.filter(path => path.color === edge.color)
      expect(rendered).toHaveLength(1)
      expect(rendered[0].points).toEqual([{ x: source.x, y: source.y }, { x: target.x, y: target.y }])
      expect(source.y).toBe(target.y)
      for (const node of [source, target]) expect(arcs.filter(([x, y]) => x === node.x && y === node.y)).toHaveLength(1)
    }
  })

  it('draws each route color, a single shared station, readable names and the full attribution', () => {
    const routes: ScenarioRoute[] = [
      { id: 'a', name: '동서선', color: '#ff1100', geometry: { type: 'LineString', coordinates: [[126, 37], [128, 37]] }, stations: [
        { id: 'a1', name: '서쪽', coordinate: [126, 37], along: { segment: 0, t: 0 } },
        { id: 'a2', name: '환승역', coordinate: [127, 37], along: { segment: 0, t: .5 }, interchangeId: 'hub' },
        { id: 'a3', name: '동쪽', coordinate: [128, 37], along: { segment: 0, t: 1 } },
      ] },
      { id: 'b', name: '남북선', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127, 37], [127, 38]] }, stations: [
        { id: 'b1', name: '환승역', coordinate: [127, 37], along: { segment: 0, t: 0 }, interchangeId: 'hub' },
        { id: 'b2', name: '북쪽', coordinate: [127, 38], along: { segment: 0, t: 1 } },
      ] },
    ]
    const card = cardLayout(1200, 675, 1)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const info: CardInfo = { routeName: '전체 가상망', color: '#ff1100', routeCount: 2, stationCount: 4, lengthKm: 25 }
    const { ctx, texts, textPositions, strokes, arcs } = recorder()
    const legend = cardLegendLayout(routes.map(route => ({ id: route.id, name: route.name, color: route.color! })), card.map.width, 16, text => [...text].length * 12)
    drawNetworkSchematicCard(ctx, card, info, 'light', graph, legend.items)
    const hub = graph.nodes.find(node => node.id === 'interchange:hub')!
    const hubText = stationTextPosition(ctx, hub.name, hub.label, hub, graph.fontSize)
    expect(textPositions.filter(item => item.text === '환승역' && item.x === hubText.x && item.y === hubText.y)).toHaveLength(1)
    expect(texts).toEqual(expect.arrayContaining(['동서선', '남북선', '서쪽', '동쪽', '북쪽', SCHEMATIC_ATTRIBUTION]))
    expect(strokes).toEqual(expect.arrayContaining(['#ff1100', '#0011ff']))
    expect(arcs.filter(([x, y]) => x === hub.x && y === hub.y)).toHaveLength(3)
    expect(graph.radius).toBeGreaterThan(graph.normalRadius)
    expect(texts).toEqual(expect.arrayContaining(['일반역', '환승역']))
    expect(texts.some(text => /거리 비례 아님|환승 정보:|기준망 자료|노선 \d+개|역 \d+개|약 .*km/.test(text))).toBe(false)
  })

  it('uses the routed geometry in the PNG instead of restoring a line through an independent station', () => {
    const routes: ScenarioRoute[] = [
      { id: 'a', name: 'A', color: '#ff1100', geometry: { type: 'LineString', coordinates: [[127, 37], [127.04, 37]] }, stations: [
        { id: 'A1', name: 'A1', coordinate: [127, 37], along: { segment: 0, t: 0 } },
        { id: 'A2', name: 'A2', coordinate: [127.04, 37], along: { segment: 0, t: 1 } },
      ] },
      { id: 'b', name: 'B', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127.02, 37], [127.03, 37]] }, stations: [
        { id: 'B1', name: 'B1', coordinate: [127.02, 37], along: { segment: 0, t: 0 } },
        { id: 'B2', name: 'B2', coordinate: [127.03, 37], along: { segment: 0, t: 1 } },
      ] },
    ]
    const card = cardLayout(1200, 675, 1)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const { ctx, paths } = recorder()
    drawNetworkSchematicCard(ctx, card, { routeName: '전체 가상망', color: '#ff1100', stationCount: 4, lengthKm: 1 }, 'light', graph, [])
    const rendered = paths.find(path => path.color === '#ff1100')!
    const casing = paths.find(path => path.color === schematicRouteCasing('light') && JSON.stringify(path.points) === JSON.stringify(rendered.points))!
    expect(casing.lineWidth).toBeGreaterThan(rendered.lineWidth)
    const independent = graph.nodes.find(node => node.name === 'B1')!
    expect(rendered.points).toHaveLength(2)
    for (let index = 1; index < rendered.points.length; index++) {
      expect(networkSegmentCircleDistance(rendered.points[index - 1], rendered.points[index], independent)).toBeGreaterThan(graph.radius + rendered.lineWidth / 2 + 2)
    }
    expect(paths.some(path => path.color === '#0011ff')).toBe(true)
  })
})
