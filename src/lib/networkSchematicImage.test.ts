import { describe, expect, it } from 'vitest'
import type { ScenarioRoute } from '../types'
import { cardLayout, cardLegendLayout, type CardInfo } from './routeImage'
import { networkSchematicLayout } from './networkSchematic'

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
    const legend = cardLegendLayout(routes.map(route => ({ id: route.id, name: route.name, color: route.color! })), card.map.width, 16, text => [...text].length * 12)
    drawNetworkSchematicCard(ctx, card, info, 'light', graph, legend.items)
    const hub = graph.nodes.find(node => node.id === 'interchange:hub')!
    expect(texts.some(text => /거리 비례 아님|환승 정보:|기준망 자료|노선 \d+개|역 \d+개|약 .*km/.test(text))).toBe(false)
  })

    const card = cardLayout(1200, 675, 1)
    const { ctx, paths } = recorder()
  })
})
