// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { BaselineStation, RailLine, ScenarioRoute, ScenarioStation } from '../types'
import { cardLayout } from './routeImage'
import { schematicLayout, type ExpressService, type SchematicLayout } from './schematicLayout'
import { drawSchematicCard } from './schematicImage'
import { SvgScene } from './svgScene'

/**
 * 나무위키 단일 노선도 양식(#72: 수인분당선·4호선 SVG, TextToLine 참고)의 고정 회귀 기준(#83).
 * 공통 문법(diagramGrammar/diagramDraw)이나 단일 배치를 바꿔 이 SVG가 달라지면 실패한다.
 * 의도한 양식 변경만 `npx vitest run -u src/lib/schematicGolden.dom.test.ts`로 갱신하고 PR에 이유를 적는다.
 */
const baseline = { lines: JSON.parse(readFileSync('public/data/rail-lines.json', 'utf8')) as RailLine[], stations: JSON.parse(readFileSync('public/data/stations.json', 'utf8')) as BaselineStation[] }
const width = (text: string, size: number, weight = 700) => [...text].reduce((sum, char) => sum + (/[\x20-\x7e]/.test(char) ? .58 : 1), 0) * size * (weight === 500 ? .96 : 1)
function measurement() {
  const ctx = { font: '', textBaseline: 'alphabetic', textAlign: 'left', measureText(text: string) {
    const [weight, size] = ctx.font.split(' '), value = width(text, parseFloat(size), Number(weight))
    return { width: value, actualBoundingBoxLeft: 0, actualBoundingBoxRight: value, actualBoundingBoxAscent: parseFloat(size) * .78, actualBoundingBoxDescent: parseFloat(size) * .2 }
  } }
  return ctx as unknown as CanvasRenderingContext2D
}
const stop = (id: string, name: string, t: number, extra: Partial<ScenarioStation> = {}): ScenarioStation => ({ id, name, coordinate: [126.9 + t * .2, 37.5], along: { segment: 0, t }, ...extra })
const route = (id: string, name: string, color: string, names: (string | [string, Partial<ScenarioStation>])[]): ScenarioRoute => ({
  id, name, color, geometry: { type: 'LineString', coordinates: [[126.9, 37.5], [127.1, 37.5]] },
  stations: names.map((item, k) => Array.isArray(item) ? stop(`${id}${k}`, item[0], k / (names.length - 1), item[1]) : stop(`${id}${k}`, item, k / (names.length - 1))),
})
const peer = route('peer', '도심관통선', '#c2185b', [['공덕', { interchangeId: 'gongdeok' }], '중간', ['합정', { interchangeId: 'hapjeong' }]])
const CASES: { name: string; route: ScenarioRoute; express?: ExpressService[]; size: [number, number] }[] = [
  { name: 'short-one-column', size: [1200, 675], route: route('a', '도심선', '#0054a6', ['시청앞', ['동대문역사문화공원', { connectsToStationId: 'seoul-metro-2-205' }], '끝역']) },
  { name: 'folded-transfers', size: [1200, 675], route: route('b', '서부순환선', '#2e7d32', [
    '김포', ['디지털미디어시티', { connectsToStationId: 'seoul-metro-6-2620' }], ['합정', { interchangeId: 'hapjeong' }], '망원', ['공덕', { interchangeId: 'gongdeok', connectsToStationId: 'seoul-metro-5-2530' }],
    '마포', '여의나루', '노량진', '대방', '신길', '영등포시장', ['왕십리', { connectsToStationId: 'seoul-metro-2-208' }], '종점',
  ]) },
  { name: 'numbered-express', size: [1080, 1350], route: route('c', '4호선', '#00a5de', [
    ['금정', { connectsToStationId: 'kr15041303-seoul-metro-4-금정' }], '산본', '수리산', '대야미', '반월', '상록수', '한대앞', '중앙', '고잔', '초지', '안산', '신길온천', ['정왕', { connectsToStationId: 'kr15041303-seoul-metro-4-정왕' }], ['오이도', { connectsToStationId: 'kr15041303-seoul-metro-4-오이도' }],
  ]), express: [{ name: '급행', stopStationIds: ['c0', 'c1', 'c4', 'c7', 'c10', 'c11', 'c12', 'c13'] }, { name: '특급', stopStationIds: ['c0', 'c7', 'c13'] }] },
]

function render(item: typeof CASES[number], theme: 'light' | 'dark') {
  const [w, h] = item.size, scene = new SvgScene({ width: w, height: h }, measurement()), card = cardLayout(w, h)
  const diagram = schematicLayout(item.route, baseline, card.map, card.labelSize, width, item.express ?? [], [item.route, peer])
  drawSchematicCard(scene.context, card, { routeName: item.route.name, color: item.route.color!, stationCount: item.route.stations.length, lengthKm: 12.3 }, theme, diagram)
  return { diagram, svg: scene.serialize() }
}

/** 양식 핵심 규칙: 세로 열 접힘(직각 경로), 역명은 오른쪽, 환승은 왼쪽 아래→오른쪽 위 45° 막대와 막대 왼쪽 약칭, 시점 배지는 첫 역 위. */
function expectReferenceForm(diagram: SchematicLayout) {
  for (let k = 1; k < diagram.path.length; k++) expect(diagram.path[k].x === diagram.path[k - 1].x || diagram.path[k].y === diagram.path[k - 1].y).toBe(true)
  for (const stopItem of diagram.stops) {
    expect(stopItem.label.x).toBeGreaterThan(stopItem.x)
    for (const mark of stopItem.marks) {
      expect(mark.from.x).toBeLessThan(stopItem.x); expect(mark.from.y).toBeGreaterThan(stopItem.y)
      expect(mark.to.x - mark.from.x).toBeCloseTo(mark.from.y - mark.to.y, 8)
    }
    for (const text of stopItem.markLabels) expect(text.box.x + text.box.width).toBeLessThan(Math.min(...stopItem.marks.map(mark => mark.from.x)))
  }
  expect(diagram.terminals[0].y).toBeLessThan(diagram.stops[0].y)
}

describe('namuwiki-form single-route diagram golden (#83)', () => {
  for (const item of CASES) for (const theme of ['light', 'dark'] as const) {
    it(`${item.name} (${theme}) keeps the reference form and identical SVG`, async () => {
      const { diagram, svg } = render(item, theme)
      expectReferenceForm(diagram)
      await expect(svg).toMatchFileSnapshot(`./__snapshots__/single-diagram/${item.name}-${theme}.svg`)
    })
  }

  it('covers folding, two-line names, abbreviations, virtual transfers and express joins', () => {
    const folded = render(CASES[1], 'light').diagram, express = render(CASES[2], 'light').diagram
    expect(folded.columns).toBeGreaterThan(1)
    expect(folded.stops.find(item => item.station.name === '디지털미디어시티')!.labelLines).toEqual(['디지털', '미디어시티'])
    expect(folded.stops.find(item => item.station.name === '공덕')!.markLabels.map(text => text.text)).toEqual(expect.arrayContaining(['5', '6', '공항', '경의중앙', '도심관통']))
    expect(express.express).toHaveLength(2)
    expect(express.terminals[0].lines).toEqual(['4'])
  })
})
