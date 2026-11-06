import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { BaselineStation, RailLine, ScenarioRoute, ScenarioStation } from '../types'
import { cardLayout, cardLegendLayout, type Rect } from './routeImage'
import { networkSchematicLayout } from './networkSchematic'

const real = { lines: JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[], stations: JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[] }
const byName = (name: string, line: string) => real.stations.find(item => item.name === name && item.lineIds.includes(line))!.id
const measure = (text: string, size: number) => [...text].length * size
const at = (id: string, name: string, lon: number, lat: number, t: number, extra: Partial<ScenarioStation> = {}): ScenarioStation => ({ id, name, coordinate: [lon, lat], along: { segment: 0, t }, ...extra })
const line = (id: string, name: string, color: string, stations: ScenarioStation[]): ScenarioRoute => ({ id, name, color, geometry: { type: 'LineString', coordinates: stations.map(item => item.coordinate) }, stations })
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const gapTo = (node: { x: number; y: number }, box: Rect) => Math.hypot(Math.max(box.x - node.x, node.x - box.x - box.width, 0), Math.max(box.y - node.y, node.y - box.y - box.height, 0))
function crossesBox(a: { x: number; y: number }, b: { x: number; y: number }, box: Rect) {
  for (let k = 0; k <= 60; k++) {
    const x = a.x + (b.x - a.x) * k / 60, y = a.y + (b.y - a.y) * k / 60
    if (x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height) return true
  }
  return false
}

// 2026-11-06 진단에 쓴 서울 도심 가상 노선 3개(가상 환승 2곳, 기존 역 연결 9곳). 기존 배치는 X·정사각·인스타 크기에서 모두 실패했다.
const seoul = (): ScenarioRoute[] => [
  line('west', '서부순환선', '#2e7d32', [
    at('w1', '김포공항', 126.8013, 37.5624, 0, { connectsToStationId: byName('김포공항', 'seoul-metro-5') }), at('w2', '디지털미디어시티', 126.8995, 37.5770, .15, { connectsToStationId: byName('디지털미디어시티', 'seoul-metro-6') }),
    at('w3', '홍대입구', 126.9244, 37.5572, .3, { connectsToStationId: byName('홍대입구', 'seoul-metro-2') }), at('w4', '공덕', 126.9514, 37.5443, .45, { interchangeId: 'gongdeok', connectsToStationId: byName('공덕', 'seoul-metro-5') }),
    at('w5', '삼각지', 126.9730, 37.5347, .6, { interchangeId: 'samgak' }), at('w6', '노량진', 126.9425, 37.5135, .8), at('w7', '신도림', 126.8913, 37.5088, 1, { connectsToStationId: byName('신도림', 'seoul-metro-2') }),
  ]),
  line('core', '도심관통선', '#c2185b', [
    at('c1', '서울역', 126.9726, 37.5547, 0, { connectsToStationId: byName('서울역', 'arex-airport-railroad') }), at('c2', '공덕', 126.9514, 37.5443, .25, { interchangeId: 'gongdeok' }),
    at('c3', '여의도', 126.9243, 37.5216, .5), at('c4', '영등포', 126.9071, 37.5156, .75), at('c5', '구로디지털단지', 126.9013, 37.4852, 1),
  ]),
  line('ten', '10호선', '#1565c0', [
    at('t1', '삼각지', 126.9730, 37.5347, 0, { interchangeId: 'samgak', connectsToStationId: byName('삼각지', 'seoul-metro-4') }), at('t2', '이촌', 126.9748, 37.5222, .25),
    at('t3', '옥수', 127.0137, 37.5404, .5), at('t4', '왕십리', 127.0371, 37.5612, .75, { connectsToStationId: byName('왕십리', 'seoul-metro-2') }), at('t5', '청량리', 127.0470, 37.5801, 1),
  ]),
]
const SIZES = { x: [1200, 675], square: [1080, 1080], instagram: [1080, 1350] } as const
function layoutAt(preset: keyof typeof SIZES, routes = seoul()) {
  const [width, height] = SIZES[preset]
  const legend = cardLegendLayout(routes.map(item => ({ id: item.id, name: item.name, color: item.color! })), width - 80, 16, text => [...text].length * 16)
  const card = cardLayout(width, height, legend.rows)
  return { card, diagram: networkSchematicLayout(routes, real, card.map, card.labelSize, measure) }
}

describe('octilinear network diagram (#80)', () => {
  it.each(Object.keys(SIZES) as (keyof typeof SIZES)[])('draws the Seoul three-line network at the %s preset that used to fail, inside the card', preset => {
    const { card, diagram } = layoutAt(preset)
    expect(diagram.nodes).toHaveLength(15)
    expect(diagram.fontSize).toBeGreaterThanOrEqual(Math.round(card.labelSize * .55))
    for (const node of diagram.nodes) for (const box of [node.label, ...node.markLabels.map(text => text.box)]) {
      expect(box.x).toBeGreaterThanOrEqual(card.map.x); expect(box.y).toBeGreaterThanOrEqual(card.map.y)
      expect(box.x + box.width).toBeLessThanOrEqual(card.map.x + card.map.width); expect(box.y + box.height).toBeLessThanOrEqual(card.map.y + card.map.height)
    }
  })

  it.each(Object.keys(SIZES) as (keyof typeof SIZES)[])('runs every line and terminal stub only at 0°, 45° or 90° and never through another route\'s station (%s)', preset => {
    const { diagram } = layoutAt(preset)
    for (const item of diagram.lines) for (let k = 1; k < item.points.length; k++) {
      const a = item.points[k - 1], b = item.points[k]
      const angle = Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)
      expect(Math.abs(angle - Math.round(angle))).toBeLessThan(1e-6)
      for (const node of diagram.nodes) if (!node.routeIds.includes(item.routeId)) {
        const t = Math.max(0, Math.min(1, ((node.x - a.x) * (b.x - a.x) + (node.y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2)))
        expect(Math.hypot(node.x - a.x - (b.x - a.x) * t, node.y - a.y - (b.y - a.y) * t)).toBeGreaterThan(node.symbolRadius)
      }
    }
  })

  it('excludes a route whose stops are all one interchange and survives repeated, looping and coincident stops', () => {
    const hub = (id: string) => at(id, '허브', 127, 37.5, 0, { interchangeId: 'hub' })
    const base = seoul().slice(1, 2)
    const collapsed = line('one', '한역선', '#333333', [hub('h1'), { ...hub('h2'), along: { segment: 0, t: 1 } }])
    const back = line('back', '왕복선', '#aa00aa', [at('b1', '가', 126.9, 37.6, 0), at('b2', '나', 127, 37.6, .5), at('b3', '가2', 126.9, 37.6, 1)])
    const loop = line('loop', '순환선', '#00aa00', [at('l1', '동', 127.1, 37.45, 0, { interchangeId: 'L' }), at('l2', '남', 127.05, 37.4, .33), at('l3', '서', 127, 37.45, .66), at('l4', '동', 127.1, 37.45, 1, { interchangeId: 'L' })])
    const { diagram } = layoutAt('square', [...base, collapsed, back, loop])
    expect(diagram.excludedRoutes).toBe(1)
    expect(diagram.paths.map(path => path.id)).toEqual(['core', 'back', 'loop'])
    expect(diagram.lines.every(item => item.points.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)))).toBe(true)
    const coincident = diagram.nodes.filter(node => node.name === '가' || node.name === '가2')
    expect(coincident).toHaveLength(2)
    expect(coincident[0].x !== coincident[1].x || coincident[0].y !== coincident[1].y).toBe(true)
  })

  it('draws a ten-line grid with shared corridors at the square preset', () => {
    const colors = ['#e53935', '#8e24aa', '#3949ab', '#00897b', '#f4511e', '#6d4c41', '#546e7a', '#c0ca33', '#d81b60', '#1e88e5']
    const rows = Array.from({ length: 5 }, (_unused, h) => line(`h${h}`, `가로${h + 1}선`, colors[h], Array.from({ length: 7 }, (_none, k) => at(`h${h}-${k}`, `가로${h}역${k}`, 126.85 + k * .04 + (h % 2) * .01, 37.45 + h * .04 + (k % 3) * .004, k / 6, k % 2 ? { interchangeId: `x${h}-${k}` } : {}))))
    const columns = [1, 3, 5, 5].map((k, v) => line(`v${v}`, `세로${v + 1}선`, colors[5 + v], rows.map((row, h) => at(`v${v}-${h}`, row.stations[k].name, ...row.stations[k].coordinate, h / 4, { interchangeId: row.stations[k].interchangeId }))))
    const { diagram } = layoutAt('square', [...rows, ...columns])
    expect(diagram.nodes).toHaveLength(35)
    // 세로3·4선은 다섯 환승역을 함께 지나므로 평행한 두 차선으로 그린다.
    const [three, four] = ['v2', 'v3'].map(id => diagram.lines.find(item => item.routeId === id)!)
    const hub = diagram.nodes.find(node => node.id === 'interchange:x2-5')!
    const nearest = (points: { x: number; y: number }[]) => Math.min(...points.map(point => Math.hypot(point.x - hub.x, point.y - hub.y)))
    expect(nearest(three.points)).toBeGreaterThan(0)
    expect(nearest(four.points)).toBeGreaterThan(0)
  })

  it.each(Object.keys(SIZES) as (keyof typeof SIZES)[])('places each name next to its own station without touching lines or other names (%s)', preset => {
    const { diagram } = layoutAt(preset)
    const texts = diagram.nodes.flatMap(node => [node.label, ...node.markLabels.map(text => text.box)])
    for (const node of diagram.nodes) {
      const own = gapTo(node, node.label)
      expect(own).toBeLessThanOrEqual(diagram.fontSize * 2.6)
      // 이웃 역 이름으로 읽히지 않도록 다른 어느 역보다 자기 역에 가깝다.
      for (const other of diagram.nodes) if (other !== node) expect(gapTo(other, node.label)).toBeGreaterThan(own)
    }
    texts.forEach((box, index) => texts.slice(index + 1).forEach(other => expect(overlaps(box, other)).toBe(false)))
    for (const item of diagram.lines) for (let k = 1; k < item.points.length; k++) for (const box of texts) expect(crossesBox(item.points[k - 1], item.points[k], box)).toBe(false)
  })

  it('marks existing-line transfers with 45° bars and diagram abbreviations and merges virtual interchanges into one station', () => {
    const { diagram } = layoutAt('square')
    const gongdeok = diagram.nodes.find(node => node.id === 'interchange:gongdeok')!
    expect(diagram.nodes.filter(node => node.name === '공덕')).toHaveLength(1)
    expect(gongdeok.routeIds).toEqual(['west', 'core'])
    expect(gongdeok.linked).toBe(true)
    expect(gongdeok.markLabels.map(text => text.text)).toEqual(expect.arrayContaining(['5', '6', '공항', '경의중앙']))
    expect(gongdeok.markLabels.map(text => text.text)).not.toContain('공항철도')
    for (const mark of gongdeok.marks) {
      expect(Math.abs(mark.from.x - mark.to.x)).toBeCloseTo(Math.abs(mark.from.y - mark.to.y), 8)
      expect(Math.hypot(mark.to.x - gongdeok.x, mark.to.y - gongdeok.y)).toBeLessThan(gongdeok.symbolRadius)
    }
    // 가상 노선끼리의 환승은 한 역으로 합쳐 그리므로 상대 가상 노선 막대는 두지 않는다.
    expect(gongdeok.marks.some(mark => mark.lineId.startsWith('scenario:'))).toBe(false)
    expect(diagram.terminals.map(item => [item.routeId, item.lines.join('')])).toEqual([['west', '서부순환'], ['west', '서부순환'], ['core', '도심관통'], ['core', '도심관통'], ['ten', '10'], ['ten', '10']])
  })

  it('bundles routes running together between explicit interchanges into parallel lanes covered by the interchange symbol', () => {
    const shared = (id: string, color: string, last: number): ScenarioRoute => line(id, `${id}선`, color, [
      at(`${id}-a`, `${id}시점`, 126.9, last, 0), at(`${id}-b`, '합류', 127, 37.55, .25, { interchangeId: 'p' }), at(`${id}-c`, '중간', 127.05, 37.55, .5, { interchangeId: 'q' }),
      at(`${id}-d`, '분기', 127.1, 37.55, .75, { interchangeId: 'r' }), at(`${id}-e`, `${id}종점`, 127.2, last, 1),
    ])
    const { diagram } = layoutAt('x', [shared('가', '#e53935', 37.6), shared('나', '#1e88e5', 37.5)])
    const middle = diagram.nodes.find(node => node.name === '중간')!
    const nearest = (points: { x: number; y: number }[]) => points.reduce((best, point) => Math.hypot(point.x - middle.x, point.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y) ? point : best)
    const a = nearest(diagram.lines[0].points), b = nearest(diagram.lines[1].points)
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(diagram.lineWidth)
    for (const lane of [a, b]) expect(Math.hypot(lane.x - middle.x, lane.y - middle.y) + diagram.lineWidth / 2).toBeLessThanOrEqual(middle.symbolRadius + 1e-6)
  })

  it('is deterministic and leaves the saved scenario untouched', () => {
    const input = seoul(), saved = JSON.stringify(input)
    expect(JSON.stringify(layoutAt('x', input).diagram)).toBe(JSON.stringify(layoutAt('x', input).diagram))
    expect(JSON.stringify(input)).toBe(saved)
  })
})
