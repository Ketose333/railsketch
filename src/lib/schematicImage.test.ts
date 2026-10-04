import { describe, expect, it, vi } from 'vitest'
import { badgeTextPosition, drawSchematicCard, SCHEMATIC_ATTRIBUTION } from './schematicImage'
import { schematicLayout } from './schematicLayout'
import { cardLayout } from './routeImage'
import type { RailLine, ScenarioRoute } from '../types'

describe('schematic rendering (#75)', () => {
  it('centers the actual ink bounds for digits and Korean badge text', () => {
    const metrics = { width: 42, actualBoundingBoxLeft: 2, actualBoundingBoxRight: 34, actualBoundingBoxAscent: 15, actualBoundingBoxDescent: 3 }
    const ctx = { measureText: () => metrics as TextMetrics }
    const position = badgeTextPosition(ctx, '경의중앙', 100, 50, 20)
    expect((position.x - metrics.actualBoundingBoxLeft + position.x + metrics.actualBoundingBoxRight) / 2).toBe(100)
    expect((position.y - metrics.actualBoundingBoxAscent + position.y + metrics.actualBoundingBoxDescent) / 2).toBe(50)
    expect(badgeTextPosition({ measureText: () => ({ width: 40 }) as TextMetrics }, '12', 100, 50, 20)).toEqual({ x: 80, y: 57 })
  })
  it('draws number badges as circles and centers every line of a multiline pill', () => {
    const texts: { text: string; x: number; y: number; fill: string; align: string; baseline: string }[] = []
    const fake = {
      fillStyle: '', strokeStyle: '', font: '', textBaseline: '', textAlign: '', lineWidth: 1, lineJoin: '',
      fillText: function (text: string, x: number, y: number) { texts.push({ text, x, y, fill: this.fillStyle, align: this.textAlign, baseline: this.textBaseline }) },
      measureText: (text: string) => ({ width: text.length * 10, actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 10, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 2 }),
      fill: vi.fn(), setLineDash: vi.fn(), fillRect: vi.fn(), strokeText: vi.fn(), save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), clip: vi.fn(), drawImage: vi.fn(), stroke: vi.fn(), roundRect: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), arc: vi.fn(), quadraticCurveTo: vi.fn(),
    }
    const route: ScenarioRoute = { id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [{ id: 'a', name: '첫역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'b' }, { id: 'c', name: '끝역', coordinate: [128, 38], along: { segment: 0, t: 1 } }] }
    const card = cardLayout(1200, 675)
    const diagram = schematicLayout(route, { stations: [{ id: 'b', name: '기존역', lineIds: ['seoul-metro-1', 'long'], coordinate: null, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }, { id: 'long', name: '매우 긴 한글 환승 노선의 전체 명칭', status: 'operating' }] as RailLine[] }, { ...card.map, width: 260 }, card.labelSize, text => text.length * 10)
    const [number, pill] = diagram.stops[0].badges
    number.color = '#ffffff'
    expect(number.shape).toBe('circle'); expect(number.box.width).toBe(number.box.height)
    expect(pill.lines.length).toBeGreaterThan(1)
    drawSchematicCard(fake as unknown as CanvasRenderingContext2D, card, { routeName: route.name, color: '#123456', stationCount: 2, lengthKm: 1 }, 'light', diagram)
    expect(fake.arc).toHaveBeenCalledWith(number.box.x + number.box.width / 2, number.box.y + number.box.height / 2, number.box.width / 2, 0, Math.PI * 2)
    expect(texts.find(text => text.text === '1')?.fill).toBe('#000000')
    for (const badge of [number, pill]) badge.lines.forEach((line, index) => {
      const drawn = texts.find(text => text.text === line)!
      expect(drawn.x + line.length * 5).toBeCloseTo(badge.box.x + badge.box.width / 2)
      expect(drawn.y - 5).toBeCloseTo(badge.box.y + badge.box.height / 2 + (index - (badge.lines.length - 1) / 2) * badge.lineHeight)
      expect(drawn.align).toBe('left'); expect(drawn.baseline).toBe('alphabetic')
    })
  })
  for (const theme of ['dark', 'light'] as const) {
    for (const color of ['#0054A6', '#ffffff', '#12151c', '#e11d48']) {
      it(`keeps route color and a contrasting outer ring for connected and ordinary stops (${theme}, ${color})`, () => {
        const strokes: { color: string; width: number }[] = []
        let drawingStation = false
        const fake = {
          fillStyle: '', strokeStyle: '', font: '', textBaseline: '', textAlign: '', lineWidth: 1, lineJoin: '',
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
        expect(strokes.map(item => item.color)).toEqual([theme === 'dark' ? '#eef1f6' : '#111827', color, theme === 'dark' ? '#eef1f6' : '#111827', color])
        expect(strokes[0].width).toBeGreaterThan(strokes[1].width)
        expect(strokes[2].width).toBeGreaterThan(strokes[3].width)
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
    expect(dashes).toContainEqual([4, 3])
    expect(fills.at(-1)).toBe('#ffffff')
    expect(fake.drawImage).not.toHaveBeenCalled()
    expect(fake.arc).toHaveBeenCalledTimes(3)
    const extra = Array.from({ length: 4 }, (_, index) => ({ ...route.stations[1], id: `extra${index}`, along: { segment: 0, t: .2 + index * .15 } }))
    const narrow = { ...card, map: { ...card.map, width: 160 } }
    const turns = schematicLayout({ ...route, stations: extra }, { lines: [], stations: [] }, narrow.map, narrow.labelSize, text => [...text].length * 10)
    expect(turns.rows).toBeGreaterThan(1)
    drawSchematicCard(ctx, narrow, { routeName: route.name, color: '#123456', stationCount: 4, lengthKm: 1 }, 'light', turns)
    expect(fake.quadraticCurveTo).toHaveBeenCalledTimes((turns.rows - 1) * 2)
    const longName = '경의선 서울역 지선 (서울역~문산)'
    const wrappedCard = { ...card, map: { ...card.map, width: 360 } }
    const wrappedBaseline = { stations: [{ ...baseline.stations[0], lineIds: ['long'] }], lines: [{ id: 'long', name: longName, status: 'operating' }] as RailLine[] }
    const wrapped = schematicLayout(route, wrappedBaseline, wrappedCard.map, wrappedCard.labelSize, text => [...text].length * 10)
    const badge = wrapped.stops[0].badges[0]
    expect(badge.lines.length).toBeGreaterThan(1)
    drawSchematicCard(ctx, wrappedCard, { routeName: route.name, color: '#123456', stationCount: 2, lengthKm: 1 }, 'light', wrapped)
    expect(badge.lines.join('')).toBe(longName)
    for (const line of badge.lines) expect(texts).toContain(line)
  })
})
