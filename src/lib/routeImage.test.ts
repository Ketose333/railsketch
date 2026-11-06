import { describe, expect, it } from 'vitest'
import { cardLayout, drawRouteCard, exportBlockReason, exportScopeBlockReason, exportScopeRoutes, fitText, formatKm, MAP_ATTRIBUTION, MAX_IMAGE_SIDE, PRESETS, presetSize, routeBounds, routeImageFilename, routeLengthKm, SITE_NAME, SITE_URL, placeStationLabels, presetNote, type CardContext, type CardInfo } from './routeImage'
import type { Coordinate } from '../types'

/** 2D 캔버스 호출을 기록하는 가짜. 글자 폭은 글자 수 × 글꼴 크기 × 0.6 으로 어림한다. */
function recorder() {
  const texts: { text: string; x: number; y: number; font: string; align: string }[] = []
  const strokes: string[] = []
  const images: number[][] = []
  const ctx = {
    fillStyle: '', strokeStyle: '', font: '10px sans-serif', textBaseline: 'alphabetic', textAlign: 'left', lineWidth: 1, lineJoin: 'miter',
    strokeText(text: string) { strokes.push(text) },
    fillRect() {}, save() {}, restore() {}, beginPath() {}, clip() {}, stroke() {}, fill() {}, roundRect() {},
    drawImage(_image: unknown, ...args: number[]) { images.push(args) },
    measureText(text: string) { const size = Number(/(\d+)px/.exec(ctx.font)?.[1] ?? 10); return { width: [...text].length * size * 0.6 } as TextMetrics },
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y, font: ctx.font, align: ctx.textAlign }) },
  }
  return { ctx: ctx as unknown as CardContext, texts, images, strokes }
}
const info: CardInfo = { routeName: '가상 1호선', color: '#12AB9F', stationCount: 8, lengthKm: 12.34, scenarioName: '강남 순환 구상' }

describe('route image presets (#65)', () => {
  it('uses the social-media sizes and a 2x current-ratio high-resolution option', () => {
    expect(PRESETS.map(item => item.id)).toEqual(['x', 'instagram', 'square', 'hires'])
    expect(presetSize('x', { width: 1, height: 1 })).toEqual({ width: 1200, height: 675 })
    expect(presetSize('instagram', { width: 1, height: 1 })).toEqual({ width: 1080, height: 1350 })
    expect(presetSize('square', { width: 1, height: 1 })).toEqual({ width: 1080, height: 1080 })
    expect(presetSize('hires', { width: 1366, height: 768 })).toEqual({ width: 2732, height: 1536 })
  })
  it('caps the high-resolution side and keeps extreme ratios usable', () => {
    const big = presetSize('hires', { width: 3840, height: 2160 })
    expect(Math.max(big.width, big.height)).toBe(MAX_IMAGE_SIDE)
    expect(big.width / big.height).toBeCloseTo(16 / 9, 2)
    const tall = presetSize('hires', { width: 390, height: 2000 })
    expect(tall.height / tall.width).toBeCloseTo(2, 2)
    expect(Math.min(tall.width, tall.height)).toBeGreaterThanOrEqual(480)
    expect(() => presetSize('nope' as never, { width: 1, height: 1 })).toThrow()
  })
})

describe('card layout math (#65)', () => {
  it.each([[1200, 675], [1080, 1350], [1080, 1080], [4096, 2048]])('uses shared gaps and matching outer whitespace in %ix%i', (width, height) => {
    for (const subtitle of [false, true]) {
      const card = cardLayout(width, height, 2, subtitle)
      expect(card.title.y).toBe(card.pad)
      expect(card.map.y - card.routeLegend.y - card.routeLegend.height).toBe(card.sectionGap)
      expect(card.footer.y - card.map.y - card.map.height).toBe(card.sectionGap)
      expect(card.attribution.y - card.footer.y - card.footer.height).toBe(card.gap)
      expect(height - card.attribution.y - card.attribution.height).toBe(card.pad)
      expect(card.routeLegend.y - card.title.y - card.title.height).toBe(card.gap)
      expect(card).toEqual(cardLayout(width, height, 2))
    }
  })
  it.each([[1200, 675], [1080, 1350], [1080, 1080], [2732, 1536]])('stacks top band, map and bottom band exactly inside %ix%i', (width, height) => {
    const layout = cardLayout(width, height)
    expect(layout.top.y).toBe(0)
    expect(layout.map.y).toBe(layout.top.height)
    expect(layout.bottom.y).toBe(layout.map.y + layout.map.height)
    expect(layout.bottom.y + layout.bottom.height).toBe(height)
    expect(layout.map.x).toBe(layout.pad)
    expect(layout.map.x * 2 + layout.map.width).toBe(width)
    for (const value of [layout.map.width, layout.map.height, layout.top.height, layout.bottom.height]) expect(Number.isInteger(value)).toBe(true)
    // 지도가 카드의 절반 이상을 차지한다.
    expect(layout.map.height / height).toBeGreaterThan(0.5)
    expect(layout.pixelRatio).toBeGreaterThanOrEqual(1)
  })
  it('scales text with the card area', () => {
    expect(cardLayout(2732, 1536).titleSize).toBeGreaterThan(cardLayout(1200, 675).titleSize * 1.8)
  })
})

describe('route numbers and names (#65)', () => {
  it('measures great-circle length in km', () => {
    // 경도 0.1°(위도 37.5°) ≈ 8.82km, 위도 0.1° ≈ 11.12km
    expect(routeLengthKm([[127, 37.5], [127.1, 37.5]])).toBeCloseTo(8.82, 1)
    expect(routeLengthKm([[127, 37.5], [127, 37.6], [127, 37.5]])).toBeCloseTo(22.24, 1)
    expect(routeLengthKm([[127, 37.5]])).toBe(0)
    expect(formatKm(12.34)).toBe('약 12.3km')
    expect(formatKm(0.04)).toBe('약 0.0km')
    expect(formatKm(1234.5)).toBe('약 1,235km')
  })
  it('builds a safe file name with the route and size', () => {
    expect(routeImageFilename('가상 1호선', { width: 1200, height: 675 })).toBe('railsketch-가상-1호선-1200x675.png')
    expect(routeImageFilename('가상 1호선', { width: 1200, height: 675 }, 'svg')).toBe('railsketch-가상-1호선-1200x675.svg')
    expect(() => routeImageFilename('노선', { width: 1200, height: 675 }, 'html' as never)).toThrow('지원하지 않는 이미지 파일 형식')
    expect(routeImageFilename('a/b:c*?"<>|', { width: 1080, height: 1080 })).toBe('railsketch-a-b-c-1080x1080.png')
    expect(routeImageFilename('   ', { width: 1080, height: 1350 })).toBe('railsketch-route-1080x1350.png')
    expect(routeImageFilename('가'.repeat(80), { width: 1, height: 1 })).toBe(`railsketch-${'가'.repeat(40)}-1x1.png`)
    // 서로게이트 쌍(이모지)은 반으로 쪼개지지 않는다.
    const emoji = routeImageFilename('🚇'.repeat(50), { width: 1, height: 1 })
    expect(emoji).toBe(`railsketch-${'🚇'.repeat(40)}-1x1.png`)
    expect(emoji).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/)
  })
  it('refuses an empty or degenerate route with a reason', () => {
    expect(exportBlockReason([])).toMatch(/노선을 먼저 그려/)
    expect(exportBlockReason([[127, 37]])).toMatch(/2개 이상/)
    expect(exportBlockReason([[127, 37], [127, 37]])).toMatch(/같은 위치/)
    expect(exportBlockReason([[127, 37], [127.1, 37]])).toBeNull()
  })
  it('fits the map to the route and its stations, including very long routes', () => {
    const long: Coordinate[] = Array.from({ length: 2000 }, (_value, index) => [126 + index * 0.001, 37 + Math.sin(index / 50) * 0.5])
    expect(routeBounds([[127, 37], [127.2, 37.1]], [[127.3, 36.9]])).toEqual([127, 36.9, 127.3, 37.1])
    const box = routeBounds(long)!
    expect(box[0]).toBe(126)
    expect(box[2]).toBeCloseTo(127.999, 3)
  })
})

describe('card drawing (#65)', () => {
  it('draws route names, map image, site and full attribution without generated commentary', () => {
    const { ctx, texts, images } = recorder()
    const layout = cardLayout(1200, 675)
    drawRouteCard(ctx, layout, info, 'dark', {} as CanvasImageSource)
    const all = texts.map(item => item.text)
    expect(all).toEqual(['가상 1호선', SITE_NAME, SITE_URL, MAP_ATTRIBUTION])
    expect(texts[2].x).toBeGreaterThan(texts[1].x)
    expect(texts[0].font).toMatch(/^800 \d+px 'Seoul Namsan'/)
    expect(texts[1].font).toMatch(/'Pretendard Variable'/)
    expect(texts[3].align).toBe('left')
    expect(images).toEqual([[layout.map.x, layout.map.y, layout.map.width, layout.map.height]])
    for (const item of texts.slice(1)) expect(item.y).toBeGreaterThan(layout.bottom.y)
    for (const item of texts.slice(1)) expect(item.y).toBeLessThan(layout.height)
    // 카드 문구에는 가운뎃점이나 대시를 쓰지 않는다.
    for (const text of all.slice(1)) expect(text).not.toMatch(/[·—–]/)
    for (const item of texts.slice(0, 1)) expect(item.y).toBeLessThan(layout.map.y)
  })
  it('always draws the full map attribution, even on narrow cards and without a map image', () => {
    for (const [width, height] of [[1200, 675], [1080, 1350], [480, 960]]) {
      const { ctx, texts } = recorder()
      drawRouteCard(ctx, cardLayout(width, height), info, 'light', null)
      const attribution = texts.find(item => item.text === MAP_ATTRIBUTION)
      expect(attribution, `${width}x${height}`).toBeTruthy()
      expect(MAP_ATTRIBUTION).toContain('© OpenStreetMap contributors')
      expect(MAP_ATTRIBUTION).toContain('OpenFreeMap')
      expect(texts.some(item => /공식 계획이 아닙니다|거리 비례 아님|환승 정보:|노선 \d+개|역 \d+개/.test(item.text))).toBe(false)
      expect(texts.some(item => item.text === SITE_URL)).toBe(true)
    }
  })
  it('ignores legacy subtitle options without reserving space and keeps line names above the map', () => {
    const normal = cardLayout(1200, 675, 1)
    const without = cardLayout(1200, 675, 1, false)
    expect(without).toEqual(normal)
    expect(cardLayout(1200, 675, 1, true)).toEqual(normal)
    expect(normal.routeLegend.y).toBe(normal.title.y + normal.title.height + normal.gap)
    const { ctx, texts } = recorder()
    drawRouteCard(ctx, without, { ...info, routeCount: 2 }, 'light', null, { legend: [{ id: 'line', name: '실제 사용자 노선명', color: '#123456', x: 0, row: 0, width: 200 }] })
    expect(texts.map(item => item.text)).not.toContain('')
    expect(texts.map(item => item.text)).not.toContain(info.scenarioName)
    expect(texts.map(item => item.text).some(text => /노선 \d+개|역 \d+개|약 .*km|시나리오 /.test(text))).toBe(false)
    expect(texts.find(item => item.text === '실제 사용자 노선명')!.y).toBeLessThan(without.map.y)
  })
  it('shortens very long route names with an ellipsis instead of overflowing', () => {
    const { ctx, texts } = recorder()
    const layout = cardLayout(1080, 1080)
    drawRouteCard(ctx, layout, { ...info, routeName: '아주 긴 노선 이름 '.repeat(12) }, 'dark', null)
    expect(texts[0].text.endsWith('…')).toBe(true)
    ctx.font = texts[0].font
    expect(ctx.measureText(texts[0].text).width).toBeLessThanOrEqual(layout.width - texts[0].x - layout.pad)
  })
  it('fitText keeps short text untouched', () => {
    const { ctx } = recorder()
    ctx.font = '10px x'
    expect(fitText(ctx, '짧음', 100)).toBe('짧음')
    expect(fitText(ctx, '가나다라마바사', 30)).toBe('가나다라…')
  })
})

describe('station labels drawn with card fonts (#65)', () => {
  const area = { x: 40, y: 140, width: 1120, height: 440 }
  const measure = (text: string) => [...text].length * 10
  it('puts labels below their station by default, at the card coordinates', () => {
    const placed = placeStationLabels([{ name: '새 역 1', x: 300, y: 300 }], measure, 16, area, 10)
    expect(placed).toHaveLength(1)
    const [label] = placed
    expect(label.box.x + label.box.width / 2).toBe(300)
    expect(label.box.y).toBe(300 + 10 + 4)
    expect(label.baseline).toBe(label.box.y + 16)
  })
  it('moves a label above or aside when it would leave the map or collide', () => {
    const nearBottom = placeStationLabels([{ name: '끝역', x: 600, y: 575 }], measure, 16, area, 10)[0]
    expect(nearBottom.box.y + nearBottom.box.height).toBeLessThanOrEqual(575)
    const pair = placeStationLabels([{ name: '가나다', x: 500, y: 300 }, { name: '라마바', x: 505, y: 330 }], measure, 16, area, 10)
    expect(pair).toHaveLength(2)
    const [a, b] = pair.map(item => item.box)
    expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false)
  })
  it('skips a label that has no free spot and never draws outside the map area', () => {
    const crowded = Array.from({ length: 12 }, (_value, index) => ({ name: `역${index}`, x: 600 + (index % 2), y: 360 + (index % 3) }))
    const placed = placeStationLabels(crowded, measure, 16, area, 10)
    expect(placed.length).toBeLessThan(crowded.length)
    for (const { box } of placed) {
      expect(box.x).toBeGreaterThanOrEqual(area.x)
      expect(box.y).toBeGreaterThanOrEqual(area.y)
      expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width)
      expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height)
    }
  })
  it('draws placed names with a theme halo in Pretendard inside the map band', () => {
    const { ctx, texts, strokes } = recorder()
    const layout = cardLayout(1200, 675)
    const labels = [{ name: '새 역 1', x: layout.map.x + 200, y: layout.map.y + 150 }, { name: '새 역 2', x: layout.map.x + 600, y: layout.map.y + 200 }]
    drawRouteCard(ctx, layout, info, 'dark', null, { labels, dotRadius: 13 })
    expect(strokes).toEqual(['새 역 1', '새 역 2'])
    const drawn = texts.filter(item => item.text.startsWith('새 역'))
    expect(drawn).toHaveLength(2)
    for (const item of drawn) {
      expect(item.font).toMatch(/^700 \d+px 'Pretendard Variable'/)
      expect(item.y).toBeGreaterThan(layout.map.y)
      expect(item.y).toBeLessThan(layout.map.y + layout.map.height)
    }
  })
  it('uses the diagram label grammar when a label colour is given: one grey, 700 for linked and 500 for plain stations (#93)', () => {
    const { ctx, texts } = recorder()
    const layout = cardLayout(1200, 675)
    const fills: string[] = []
    const spy = ctx as unknown as { fillText: (text: string, x: number, y: number) => void; fillStyle: string }
    const original = spy.fillText
    spy.fillText = (text, x, y) => { if (text.startsWith('역')) fills.push(spy.fillStyle); original(text, x, y) }
    drawRouteCard(ctx, layout, info, 'light', null, { labels: [{ name: '역 환승', x: layout.map.x + 200, y: layout.map.y + 150, linked: true }, { name: '역 일반', x: layout.map.x + 600, y: layout.map.y + 200 }], dotRadius: 13, labelColor: '#666666' })
    expect(texts.find(item => item.text === '역 환승')!.font).toMatch(/^700 /)
    expect(texts.find(item => item.text === '역 일반')!.font).toMatch(/^500 /)
    expect(fills).toEqual(['#666666', '#666666'])
  })
})

describe('high-resolution preset note (#65)', () => {
  it('describes the real output size, including the long-side cap', () => {
    expect(presetNote('x', { width: 1366, height: 768 })).toBe('16:9')
    expect(presetNote('hires', { width: 1366, height: 768 })).toBe('현재 비율 2배')
    expect(presetNote('hires', { width: 3000, height: 1600 })).toBe(`현재 비율, 긴 변 최대 ${MAX_IMAGE_SIDE}px`)
  })
})

describe('network highlight scope (#93)', () => {
  const route = (id: string, stops: number) => ({ id, name: id, geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.1, 37]] as Coordinate[] }, stations: Array.from({ length: stops }, (_, index) => ({ id: `${id}${index}`, name: `${id}${index}`, coordinate: [127 + index * .01, 37] as Coordinate, along: { segment: 0, t: index / 2 } })) })
  it('uses every drawn route like the whole network and blocks maps, a short active route or a single eligible route', () => {
    const scenario = { routes: [route('a', 2), route('b', 2), { ...route('empty', 0), geometry: { type: 'LineString' as const, coordinates: [] } }] }
    expect(exportScopeRoutes(scenario, 'highlight').map(item => item.id)).toEqual(['a', 'b'])
    expect(exportScopeBlockReason(scenario, 'highlight', 'schematic')).toBeNull()
    expect(exportScopeBlockReason(scenario, 'highlight', 'map')).toBe('노선 강조는 노선도에서만 만들 수 있습니다.')
    expect(exportScopeBlockReason({ routes: [route('a', 1), route('b', 2), route('c', 2)] }, 'highlight', 'schematic')).toBe('강조할 선택 노선에 선 위 정차역이 2개 이상 있어야 합니다.')
    expect(exportScopeBlockReason({ routes: [route('a', 2), route('b', 1)] }, 'highlight', 'schematic')).toBe('노선 강조에는 선 위 정차역이 2개 이상인 노선이 둘 이상 필요합니다.')
  })
})
