import { describe, expect, it } from 'vitest'
import type { BaselineStation, RailLine, ScenarioRoute, ScenarioStation } from '../types'
import { exportedServiceLines, isOwnFamilyRoute, placeTransferMarkRows, schematicMetrics, stationTransferBadges, transferMarkRows, transferMarks, type TransferBadge } from './diagramGrammar'
import { badgeTextLines, drawStationLabel, drawTerminalBadge, drawTransferMarkLabels, drawTransferMarks } from './diagramDraw'

const source = { coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }
const baseline = {
  stations: [
    { ...source, id: 'a1', name: '가역', lineIds: ['seoul-metro-1'] },
    { ...source, id: 'a2', name: '나역', lineIds: ['seoul-metro-1', 'korail-gyeongui-jungang-main', 'korail-gyeongui-seoul-branch'] },
    { ...source, id: 'b1', name: '다역', lineIds: ['seoul-metro-2'] },
  ] as BaselineStation[],
  lines: [
    { id: 'seoul-metro-1', name: '1호선', status: 'operating' },
    { id: 'seoul-metro-2', name: '2호선', status: 'operating' },
    { id: 'korail-gyeongui-jungang-main', name: '경의중앙선', status: 'operating' },
    { id: 'korail-gyeongui-seoul-branch', name: '경의선 서울역 지선', status: 'operating' },
  ] as RailLine[],
}
const stop = (id: string, extra: Partial<ScenarioStation> = {}): ScenarioStation => ({ id, name: id, coordinate: [127, 37], along: { segment: 0, t: 0 }, ...extra })
const badge = (text: string, color = '#123456'): TransferBadge => ({ lineId: `x:${text}`, text, color, dashed: false, official: false, filled: true })
const measure = (text: string, size: number) => [...text].length * size

describe('diagram grammar (#78)', () => {
  it('scopes exported services to the connected station complexes', () => {
    expect(exportedServiceLines([stop('s1', { connectsToStationId: 'a1' }), stop('s2')], baseline).map(line => line.id)).toEqual(['seoul-metro-1'])
    expect(exportedServiceLines([stop('s1')], baseline)).toEqual([])
  })

  it('treats a route as its own family only when every linked stop carries that line', () => {
    const all = [stop('s1', { connectsToStationId: 'a1' }), stop('s2', { connectsToStationId: 'a2' })]
    const services = exportedServiceLines(all, baseline)
    expect(isOwnFamilyRoute(all, '1', baseline, services)).toBe(true)
    expect(isOwnFamilyRoute([...all, stop('s3', { connectsToStationId: 'b1' })], '1', baseline, services)).toBe(false)
    expect(isOwnFamilyRoute(all.slice(0, 1), '1', baseline, services)).toBe(false)
  })

  it('orders a stop\'s badges: existing lines once per family, then virtual peers not already named', () => {
    const station = stop('s', { connectsToStationId: 'a2', interchangeId: 'x' })
    const peers: ScenarioRoute[] = [
      { id: 'self', name: '서부선', geometry: { type: 'LineString', coordinates: [] }, stations: [station] },
      { id: 'p1', name: '경의중앙', color: '#aa0000', geometry: { type: 'LineString', coordinates: [] }, stations: [stop('p1s', { interchangeId: 'x' })] },
      { id: 'p2', name: '남부선', color: '#00aa00', geometry: { type: 'LineString', coordinates: [] }, stations: [stop('p2s', { interchangeId: 'x' })] },
    ]
    const context = { routeId: 'self', ownName: '서부', ownFamily: false, baseline, exportedServices: exportedServiceLines([station], baseline), routes: peers }
    expect(stationTransferBadges(station, context).map(item => item.lineId)).toEqual(['seoul-metro-1', 'korail-gyeongui-jungang-main', 'scenario:p2'])
    expect(stationTransferBadges(station, { ...context, ownName: '1', ownFamily: true }).map(item => item.lineId)).toEqual(['korail-gyeongui-jungang-main', 'scenario:p2'])
  })

  it('places 45° marks side by side and groups consecutive numbered lines on one row', () => {
    const m = schematicMetrics(16)
    const marks = transferMarks([badge('1'), badge('2')], m)
    for (const mark of marks) expect(mark.to.x - mark.from.x).toBeCloseTo(mark.from.y - mark.to.y)
    expect(marks[0].from.x + marks[1].from.x).toBeCloseTo(2 * -m.markLow * Math.SQRT1_2)
    const rows = transferMarkRows([badge('1'), badge('2'), badge('공항철도'), badge('9')], m, measure)
    expect(rows.map(row => row.items.map(item => item.text))).toEqual([['1', '2'], ['공항철도'], ['9']])
    const texts = placeTransferMarkRows(rows, 100, 0, 16)
    expect(texts.filter(text => text.box.y === texts[0].box.y).map(text => text.text)).toEqual(['1', '2'])
    for (const row of rows) {
      const last = texts.filter(text => row.items.some(item => item.text === text.text)).at(-1)!
      expect(last.box.x + last.box.width).toBeCloseTo(100)
    }
  })

  it('draws dashed marks for unopened lines and bold labels for interchanges', () => {
    const calls: string[] = []
    const ctx = { save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() { calls.push(`stroke:${ctx.lineCap}`) },
      setLineDash(value: number[]) { calls.push(`dash:${value.length}`) }, fillText(text: string) { calls.push(`text:${text}:${ctx.font.split(' ')[0]}`) },
      measureText: (text: string) => ({ width: [...text].length * 10 }), font: '', lineCap: 'round', strokeStyle: '', lineWidth: 1, fillStyle: '', textBaseline: 'alphabetic', textAlign: 'left' }
    const marks = transferMarks([badge('1'), { ...badge('신선'), dashed: true }], schematicMetrics(16))
    drawTransferMarks(ctx as unknown as CanvasRenderingContext2D, marks, 3, 'light')
    drawStationLabel(ctx as unknown as CanvasRenderingContext2D, { x: 0, y: 0, width: 50, height: 40 }, ['디지털', '미디어시티'], true, 16, 'light')
    expect(calls).toEqual(['dash:0', 'stroke:butt', 'dash:2', 'stroke:butt', 'text:디지털:700', 'text:미디어시티:700'])
  })

  it('shares one baseline per mark-label row and picks readable terminal text', () => {
    const texts: { text: string; y: number; fill: string }[] = [], strokes: string[] = []
    const ctx = { font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textAlign: 'left', textBaseline: 'alphabetic', beginPath() {}, arc() {}, fill() {}, stroke() { strokes.push(ctx.strokeStyle) },
      measureText: (text: string) => ({ width: [...text].length * 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: [...text].length * 10, actualBoundingBoxAscent: text === '1' ? 9 : 7, actualBoundingBoxDescent: 1 }),
      fillText(text: string, _x: number, y: number) { texts.push({ text, y, fill: ctx.fillStyle }) } }
    const rows = transferMarkRows([badge('1', '#0052a4'), badge('2', '#00a84d')], schematicMetrics(16), measure)
    drawTransferMarkLabels(ctx as unknown as CanvasRenderingContext2D, placeTransferMarkRows(rows, 100, 0, 16), 'light')
    expect(texts.map(text => [text.text, text.fill])).toEqual([['1', '#0052a4'], ['2', '#00a84d']])
    expect(texts[0].y).toBe(texts[1].y)
    texts.length = 0
    const terminal = { x: 0, y: 0, radius: 12, size: 12, lines: ['서부'], lineHeight: 12 }
    drawTerminalBadge(ctx as unknown as CanvasRenderingContext2D, terminal, '#0052a4', 'light', false)
    drawTerminalBadge(ctx as unknown as CanvasRenderingContext2D, terminal, '#fff7c2', 'light', true)
    expect(texts.map(text => text.fill)).toEqual(['#ffffff', '#000000'])
    expect(strokes).toHaveLength(1)
  })

  it('stacks multi-line terminal badge text on shared baselines and centres the whole ink block (#97)', () => {
    // '가상'은 받침 없는 글자처럼 아래 잉크가 얕고 '도심'은 깊다고 가정한다. 줄마다 자기 잉크로 가운데를 맞추면 기준선 간격이 달라진다.
    const ink: Record<string, { a: number; d: number; l: number; r: number }> = { 가상: { a: 9, d: 1, l: 0, r: 20 }, 도심: { a: 8, d: 2.5, l: .5, r: 19 } }
    const ctx = { measureText: (text: string) => ({ width: 20, actualBoundingBoxAscent: ink[text].a, actualBoundingBoxDescent: ink[text].d, actualBoundingBoxLeft: ink[text].l, actualBoundingBoxRight: ink[text].r }) as unknown as TextMetrics }
    const [first, second] = badgeTextLines(ctx, ['가상', '도심'], 100, 50, 10, 10.5)
    expect(second.y - first.y).toBeCloseTo(10.5, 8)
    const top = first.y - ink.가상.a, bottom = second.y + ink.도심.d
    expect((top + bottom) / 2).toBeCloseTo(50, 8)
    expect(first.x).toBeCloseTo(100 - 10, 8)
    expect(second.x).toBeCloseTo(100 + (.5 - 19) / 2, 8)
    // 한 줄(번호 배지)은 기존과 같은 잉크 가운데 배치다.
    const [one] = badgeTextLines({ measureText: () => ({ width: 10, actualBoundingBoxAscent: 7, actualBoundingBoxDescent: 0, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 }) as unknown as TextMetrics }, ['4'], 0, 0, 10, 10.5)
    expect(one).toMatchObject({ x: -5, y: 3.5 })
  })
})
