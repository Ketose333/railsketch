import { describe, expect, it, vi } from 'vitest'
import { drawSchematicCard } from './schematicImage'
import { badgeTextPosition, drawSchematicLegend, SCHEMATIC_ATTRIBUTION, schematicMarkColor } from './diagramDraw'
import { contrastRatio } from './colorContrast'
import { schematicLayout } from './schematicLayout'
import { cardLayout } from './routeImage'
import type { RailLine, ScenarioRoute } from '../types'

describe('schematic rendering (#75)', () => {
  it.each([{ theme: 'light' as const, color: '#ffffff' }, { theme: 'dark' as const, color: '#12151c' }])('protects the ordinary-station legend symbol when its user color matches the $theme background', ({ theme, color }) => {
    const strokes: { color: string; width: number; symbol: number }[] = []
    let symbol = -1
    const fake = {
      fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', textBaseline: '',
      beginPath() {}, arc() { symbol++ }, fill() {}, fillText() {},
      measureText(text: string) { return { width: text.length * 10 } as TextMetrics },
      stroke() { strokes.push({ color: fake.strokeStyle, width: fake.lineWidth, symbol }) },
    }
    drawSchematicLegend(fake as unknown as CanvasRenderingContext2D, { x: 0, y: 0, width: 900, height: 50 }, theme, 16, color)
    const ordinary = strokes.filter(stroke => stroke.symbol === 0)
    expect(ordinary.map(stroke => stroke.color)).toEqual(color === '#ffffff' ? ['#111827', color] : [color])
    if (ordinary.length > 1) expect(ordinary[0].width).toBeGreaterThan(ordinary[1].width)
  })
  it('centers the actual ink bounds for digits and Korean badge text', () => {
    const metrics = { width: 42, actualBoundingBoxLeft: 2, actualBoundingBoxRight: 34, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 3 }
    const ctx = { measureText: () => metrics as TextMetrics }
    const position = badgeTextPosition(ctx, '경의중앙', 100, 50, 20)
    expect((position.x - metrics.actualBoundingBoxLeft + position.x + metrics.actualBoundingBoxRight) / 2).toBe(100)
    expect((position.y - metrics.actualBoundingBoxAscent + position.y + metrics.actualBoundingBoxDescent) / 2).toBe(50)
    expect(badgeTextPosition({ measureText: () => ({ width: 40 }) as TextMetrics }, '12', 100, 50, 20)).toEqual({ x: 80, y: 57 })
  })
  it('draws 45° transfer marks in line colours with numbered labels on one shared baseline', () => {
    const texts: { text: string; x: number; y: number; fill: string }[] = [], segments: { from: number[]; to: number[]; color: string }[] = []
    let from: number[] = []
    const fake = {
      fillStyle: '', strokeStyle: '', font: '', textBaseline: '', textAlign: '', lineWidth: 1, lineJoin: '', lineCap: '',
      fillText: function (text: string, x: number, y: number) { texts.push({ text, x, y, fill: this.fillStyle }) },
      measureText: (text: string) => ({ width: text.length * 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 10, actualBoundingBoxAscent: text === '5' ? 14 : 12, actualBoundingBoxDescent: text === '2' ? 3 : 2 }),
      fill: vi.fn(), setLineDash: vi.fn(), fillRect: vi.fn(), strokeText: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clip: vi.fn(), drawImage: vi.fn(), roundRect: vi.fn(), arc: vi.fn(), quadraticCurveTo: vi.fn(),
      moveTo: (x: number, y: number) => { from = [x, y] }, lineTo: function (x: number, y: number) { segments.push({ from, to: [x, y], color: this.strokeStyle }) }, stroke: vi.fn(),
    }
    const route: ScenarioRoute = { id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [{ id: 'a', name: '첫역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'b' }, { id: 'c', name: '끝역', coordinate: [128, 38], along: { segment: 0, t: 1 } }] }
    const card = cardLayout(1200, 675)
    const lines = [{ id: 'seoul-metro-2', name: '2호선', status: 'operating' }, { id: 'seoul-metro-5', name: '5호선', status: 'operating' }] as RailLine[]
    const diagram = schematicLayout(route, { stations: [{ id: 'b', name: '기존역', lineIds: ['seoul-metro-2', 'seoul-metro-5'], coordinate: null, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }], lines }, card.map, card.labelSize, text => text.length * 10)
    drawSchematicCard(fake as unknown as CanvasRenderingContext2D, card, { routeName: route.name, color: '#123456', stationCount: 2, lengthKm: 1 }, 'light', diagram)
    for (const mark of diagram.stops[0].marks) {
      const drawn = segments.find(segment => segment.from[0] === mark.from.x && segment.from[1] === mark.from.y)!
      expect(drawn.to).toEqual([mark.to.x, mark.to.y]); expect(drawn.color).toBe(mark.color)
    }
    const two = texts.find(text => text.text === '2')!, five = texts.find(text => text.text === '5')!
    expect(two.y).toBe(five.y)
    expect(five.x).toBeGreaterThan(two.x)
    expect(two.fill).toBe(diagram.stops[0].marks[0].color)
  })
  it('lightens low-contrast transfer line colours only on the dark card', () => {
    for (const color of ['#004A85', '#7C4932', '#000000']) {
      expect(schematicMarkColor('light', color)).toBe(color)
      expect(contrastRatio(schematicMarkColor('dark', color), '#12151c')).toBeGreaterThanOrEqual(3)
    }
    expect(schematicMarkColor('dark', '#ffcd12')).toBe('#ffcd12')
  })
  for (const theme of ['dark', 'light'] as const) {
    for (const color of ['#0054A6', '#ffffff', '#12151c', '#e11d48']) {
      it(`draws a black ring for interchanges and a route-colour ring for ordinary stops (${theme}, ${color})`, () => {
        const strokes: { color: string; width: number }[] = []
        let drawingStation = false
        const fake = {
          fillStyle: '', strokeStyle: '', font: '', textBaseline: '', textAlign: '', lineWidth: 1, lineJoin: '', lineCap: '',
          fillText: vi.fn(), measureText: (text: string) => ({ width: text.length * 10 }), fill: vi.fn(), setLineDash: vi.fn(),
          fillRect: vi.fn(), strokeText: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: () => { drawingStation = false }, clip: vi.fn(), drawImage: vi.fn(),
          stroke: function () { if (drawingStation) strokes.push({ color: this.strokeStyle, width: this.lineWidth }) },
          roundRect: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: () => { drawingStation = true }, quadraticCurveTo: vi.fn(),
        }
        const route: ScenarioRoute = { id: 'r', name: '노선', color, geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
          { id: 's1', name: '연결역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'existing' },
          { id: 's2', name: '일반역', coordinate: [128, 38], along: { segment: 0, t: 1 } },
        ] }
        const card = cardLayout(1200, 675)
        const diagram = schematicLayout(route, { lines: [], stations: [{ id: 'existing', name: '기존역', lineIds: [], coordinate: [127, 37], sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }] }, card.map, card.labelSize, text => text.length * 10)
        drawSchematicCard(fake as unknown as CanvasRenderingContext2D, card, { routeName: route.name, color, stationCount: 2, lengthKm: 1 }, theme, diagram)
        const protectedWhite = color === '#ffffff', stationStrokes = strokes.slice(-((protectedWhite ? 3 : 2) + (theme === 'dark' ? 1 : 0)))
        // 어두운 배경에서는 검은 환승 테 바깥에 흰 테를 더해 배경과 구분한다.
        expect(stationStrokes.map(item => item.color)).toEqual(['#000000', ...(theme === 'dark' ? ['#ffffff'] : []), ...(protectedWhite ? ['#111827', color] : [color])])
        if (protectedWhite) expect(stationStrokes.at(-2)!.width).toBeGreaterThan(stationStrokes.at(-1)!.width)
        expect(diagram.transferRadius).toBeGreaterThan(diagram.radius)
      })
    }
  }
  it('renders every label and badge, visibly dashed future lines and only diagram attribution', () => {
    const texts: string[] = []
    const fills: string[] = []
    const dashes: number[][] = []
    const fake = {
      fillStyle: '', strokeStyle: '', font: '', textBaseline: '', textAlign: '', lineWidth: 1, lineJoin: '',
      fillText: (text: string) => texts.push(text), measureText: (text: string) => ({ width: [...text].length * 10 }),
      fill: function () { fills.push(this.fillStyle) }, setLineDash: (dash: number[]) => dashes.push(dash),
      fillRect: vi.fn(), strokeText: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clip: vi.fn(), drawImage: vi.fn(), stroke: vi.fn(), roundRect: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), quadraticCurveTo: vi.fn(),
    }
    const ctx = fake as unknown as CanvasRenderingContext2D
    const route: ScenarioRoute = { id: 'r', name: '시험 노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
      { id: 's1', name: '첫 역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'b1' },
      { id: 's2', name: '끝 역', coordinate: [128, 38], along: { segment: 0, t: 1 } },
    ] }
    const baseline = { stations: [{ id: 'b1', name: '기존역', lineIds: ['seoul-metro-1'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'construction' }] as RailLine[] }
    const card = cardLayout(1200, 675)
    const diagram = schematicLayout(route, baseline, card.map, card.labelSize, text => [...text].length * 10)
    drawSchematicCard(ctx, card, { routeName: route.name, color: '#123456', stationCount: 2, lengthKm: 1 }, 'light', diagram)
    expect(texts).toContain('첫 역')
    expect(texts).toContain('끝 역')
    expect(texts).toContain('1')
    expect(texts).toContain(SCHEMATIC_ATTRIBUTION)
    expect(texts.some(text => /completeness|draft|조사 중/.test(text))).toBe(false)
    expect(texts.some(text => /OpenFreeMap|OpenMapTiles/.test(text))).toBe(false)
    expect(dashes).toContainEqual([diagram.markWidth * 1.6, diagram.markWidth * 1.2])
    expect(fills.at(-1)).toBe('#ffffff')
    expect(fake.drawImage).not.toHaveBeenCalled()
    // 범례 2 + 종점 배지 2 + 역 2. 급행이 없으면 급행 범례를 넣지 않는다.
    expect(fake.arc).toHaveBeenCalledTimes(6)
    expect(texts).not.toContain('급행 정차')
    expect(texts).toEqual(expect.arrayContaining(['일반역', '환승역']))
    expect(texts.some(text => /거리 비례 아님|환승 정보:|기준망 자료|역 \d+개|약 .*km/.test(text))).toBe(false)
    const extra = Array.from({ length: 12 }, (_, index) => ({ ...route.stations[1], id: `extra${index}`, along: { segment: 0, t: .05 + index * .07 } }))
    const short = { ...card, map: { ...card.map, height: 360 } }
    const turns = schematicLayout({ ...route, stations: extra }, { lines: [], stations: [] }, short.map, short.labelSize, text => [...text].length * 10)
    expect(turns.columns).toBeGreaterThan(1)
    fake.arc.mockClear()
    drawSchematicCard(ctx, short, { routeName: route.name, color: '#123456', stationCount: 12, lengthKm: 1 }, 'light', turns)
    // 열 사이마다 둥근 모서리 2개(원호)로 접는다.
    expect(fake.arc.mock.calls.filter(call => Math.abs(call[2] - turns.corner) < 1e-9)).toHaveLength((turns.columns - 1) * 2)
  })
})
