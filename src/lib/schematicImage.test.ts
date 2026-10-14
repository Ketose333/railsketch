import { describe, expect, it, vi } from 'vitest'
import { schematicLayout } from './schematicLayout'
import { cardLayout } from './routeImage'
import type { RailLine, ScenarioRoute } from '../types'

describe('schematic rendering', () => {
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
  })
  it('centers the actual ink bounds for digits and Korean badge text', () => {
    const metrics = { width: 42, actualBoundingBoxLeft: 2, actualBoundingBoxRight: 34, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 3 }
    const ctx = { measureText: () => metrics as TextMetrics }
    const position = badgeTextPosition(ctx, '경의중앙', 100, 50, 20)
    expect((position.x - metrics.actualBoundingBoxLeft + position.x + metrics.actualBoundingBoxRight) / 2).toBe(100)
    expect((position.y - metrics.actualBoundingBoxAscent + position.y + metrics.actualBoundingBoxDescent) / 2).toBe(50)
    expect(badgeTextPosition({ measureText: () => ({ width: 40 }) as TextMetrics }, '12', 100, 50, 20)).toEqual({ x: 80, y: 57 })
  })
    const fake = {
    }
    const route: ScenarioRoute = { id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [{ id: 'a', name: '첫역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'b' }, { id: 'c', name: '끝역', coordinate: [128, 38], along: { segment: 0, t: 1 } }] }
    const card = cardLayout(1200, 675)
    drawSchematicCard(fake as unknown as CanvasRenderingContext2D, card, { routeName: route.name, color: '#123456', stationCount: 2, lengthKm: 1 }, 'light', diagram)
  })
  for (const theme of ['dark', 'light'] as const) {
    for (const color of ['#0054A6', '#ffffff', '#12151c', '#e11d48']) {
        const strokes: { color: string; width: number }[] = []
        let drawingStation = false
        const fake = {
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
    expect(fills.at(-1)).toBe('#ffffff')
    expect(fake.drawImage).not.toHaveBeenCalled()
    expect(texts).toEqual(expect.arrayContaining(['일반역', '환승역']))
    expect(texts.some(text => /거리 비례 아님|환승 정보:|기준망 자료|역 \d+개|약 .*km/.test(text))).toBe(false)
  })
})
