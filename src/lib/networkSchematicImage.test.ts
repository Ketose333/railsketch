import { describe, expect, it } from 'vitest'
import type { ScenarioRoute } from '../types'
import { cardLayout, cardLegendLayout, type CardInfo } from './routeImage'
import { networkSchematicLayout } from './networkSchematic'
import { drawNetworkSchematicCard, traceNetworkLine } from './networkSchematicImage'
import { schematicRouteCasing, SCHEMATIC_ATTRIBUTION, SCHEMATIC_LABEL, SCHEMATIC_MUTED } from './diagramDraw'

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

describe('whole network schematic rendering (#80)', () => {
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

  it.each(['light', 'dark'] as const)('highlights only the chosen route over the same layout and mutes the others (#93, %s)', theme => {
    const card = cardLayout(1200, 675)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const info: CardInfo = { routeName: '남북선', color: '#0011ff', stationCount: 2, lengthKm: 10 }
    const plain = recorder(), lit = recorder()
    drawNetworkSchematicCard(plain.ctx, card, info, theme, graph, [])
    drawNetworkSchematicCard(lit.ctx, card, info, theme, graph, [], 'b')
    const muted = SCHEMATIC_MUTED[theme]
    const routeStrokes = (paths: typeof lit.paths) => paths.filter(path => path.lineWidth === graph.lineWidth).map(path => path.color)
    // 기본은 그대로, 강조는 다른 노선을 회색으로 먼저 그리고 강조 노선을 마지막에 둔다.
    expect(routeStrokes(plain.paths)).toEqual(expect.arrayContaining(['#ff1100', '#0011ff']))
    expect(routeStrokes(lit.paths)).not.toContain('#ff1100')
    expect(routeStrokes(lit.paths)).toEqual([muted.line, '#0011ff'])
    // 같은 배치: 역명과 역 기호 수는 같다.
    expect(lit.arcs.length).toBe(plain.arcs.length)
    for (const name of ['서쪽', '동쪽', '북쪽', '환승역']) expect(lit.texts).toContain(name)
  })

  it('paints muted terminal badges before the highlighted ones (#93 리뷰)', () => {
    const card = cardLayout(1200, 675)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const { ctx } = recorder()
    const fills: string[] = []
    const spy = ctx as unknown as { fill: () => void; fillStyle: string }
    spy.fill = () => { fills.push(spy.fillStyle) }
    drawNetworkSchematicCard(ctx, card, { routeName: '동서선', color: '#ff1100', stationCount: 3, lengthKm: 10 }, 'light', graph, [], 'a')
    const muted = fills.lastIndexOf(SCHEMATIC_MUTED.light.line), lit = fills.lastIndexOf('#ff1100') // 첫 노선색 칠은 제목 띠다
    expect(muted).toBeGreaterThanOrEqual(0)
    expect(lit).toBeGreaterThan(muted)
  })

  it('keeps transfer marks and their line names only on the highlighted route (#93)', () => {
    const card = cardLayout(1200, 675)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const fills: string[] = []
    const { ctx } = recorder()
    const spy = ctx as unknown as { fillText: (text: string, x: number, y: number) => void; fillStyle: string }
    const original = spy.fillText
    spy.fillText = (text, x, y) => { fills.push(`${text}|${spy.fillStyle}`); original(text, x, y) }
    drawNetworkSchematicCard(ctx, card, { routeName: '남북선', color: '#0011ff', stationCount: 2, lengthKm: 10 }, 'light', graph, [], 'b')
    expect(fills).toContain(`서쪽|${SCHEMATIC_MUTED.light.label}`)
    expect(fills).toContain(`동쪽|${SCHEMATIC_MUTED.light.label}`)
    expect(fills).toContain(`북쪽|${SCHEMATIC_LABEL.light}`)
    expect(fills).toContain(`환승역|${SCHEMATIC_LABEL.light}`)
  })

  it('draws each route color through its stations, one shared interchange, terminal badges, names and the full attribution', () => {
    const card = cardLayout(1200, 675, 1)
    const graph = networkSchematicLayout(routes, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const info: CardInfo = { routeName: '전체 가상망', color: '#ff1100', routeCount: 2, stationCount: 4, lengthKm: 25 }
    const { ctx, texts, strokes, arcs, paths } = recorder()
    const legend = cardLegendLayout(routes.map(route => ({ id: route.id, name: route.name, color: route.color! })), card.map.width, 16, text => [...text].length * 12)
    drawNetworkSchematicCard(ctx, card, info, 'light', graph, legend.items)
    const hub = graph.nodes.find(node => node.id === 'interchange:hub')!
    expect(graph.nodes.filter(node => node.name === '환승역')).toHaveLength(1)
    expect(texts.filter(text => text === '환승역')).toHaveLength(2) // 역명 1회 + 기호 범례 1회
    expect(texts).toEqual(expect.arrayContaining(['동서선', '남북선', '서쪽', '동쪽', '북쪽', '일반역', SCHEMATIC_ATTRIBUTION]))
    expect(strokes).toEqual(expect.arrayContaining(['#ff1100', '#0011ff', '#000000']))
    // 노선마다 한 경로(종점 배지까지)로 그리고, 그 경로는 모든 정차역 중심을 지난다.
    for (const line of graph.lines) {
      const drawn = paths.filter(path => path.color === line.color && path.lineWidth === graph.lineWidth)
      expect(drawn).toHaveLength(1)
      const ids = graph.paths.find(path => path.id === line.routeId)!.nodeIds
      for (const id of ids) {
        const node = graph.nodes.find(item => item.id === id)!
        expect(line.points.some(point => Math.hypot(point.x - node.x, point.y - node.y) < 1e-6) || line.points.some((point, k) => k > 0 && Math.abs((point.x - line.points[k - 1].x) * (node.y - point.y) - (point.y - line.points[k - 1].y) * (node.x - point.x)) < 1e-6)).toBe(true)
      }
    }
    expect(graph.terminals).toHaveLength(4)
    for (const terminal of graph.terminals) expect(arcs.some(([x, y, r]) => x === terminal.x && y === terminal.y && r === terminal.radius)).toBe(true)
    expect(arcs.some(([x, y, r]) => x === hub.x && y === hub.y && r === hub.symbolRadius)).toBe(true)
    expect(graph.transferRadius).toBeGreaterThan(graph.radius)
    expect(texts.some(text => /거리 비례 아님|환승 정보:|기준망 자료|노선 \d+개|역 \d+개|약 .*km/.test(text))).toBe(false)
  })

  it('protects a route color that disappears into the card with a casing', () => {
    const faint: ScenarioRoute[] = [{ ...routes[0], color: '#ffffff' }, routes[1]]
    const card = cardLayout(1200, 675, 1)
    const graph = networkSchematicLayout(faint, { stations: [], lines: [] }, card.map, card.labelSize, (text, size) => [...text].length * size)
    const { ctx, paths } = recorder()
    drawNetworkSchematicCard(ctx, card, { routeName: '전체 가상망', color: '#ffffff', stationCount: 4, lengthKm: 1 }, 'light', graph, [])
    const white = paths.find(path => path.color === '#ffffff' && path.lineWidth === graph.lineWidth)!
    const casing = paths.find(path => path.color === schematicRouteCasing('light') && JSON.stringify(path.points) === JSON.stringify(white.points))!
    expect(casing.lineWidth).toBeGreaterThan(white.lineWidth)
    expect(paths.some(path => path.color === schematicRouteCasing('light') && path.points.length > 1 && JSON.stringify(path.points) !== JSON.stringify(white.points) && path.lineWidth > graph.lineWidth)).toBe(false)
  })

  it('rounds 45° and 90° bends with a short curve and passes straight through collinear points', () => {
    const calls: string[] = []
    const ctx = { beginPath() { calls.push('begin') }, moveTo(x: number, y: number) { calls.push(`M${x},${y}`) }, lineTo(x: number, y: number) { calls.push(`L${x},${y}`) }, quadraticCurveTo(cx: number, cy: number, x: number, y: number) { calls.push(`Q${cx},${cy},${x},${y}`) } }
    traceNetworkLine(ctx, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }], 4)
    expect(calls).toEqual(['begin', 'M0,0', 'L10,0', 'L16,0', 'Q20,0,20,4', 'L20,20'])
    calls.length = 0
    traceNetworkLine(ctx, [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }], 100)
    // 꺾임 반경은 앞뒤 구간 절반을 넘지 않는다.
    expect(calls[2]).toBe('L5,0')
    expect(calls[3]).toMatch(/^Q10,0,/)
  })
})
