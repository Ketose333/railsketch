// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { CARD_FONTS, SITE_NAME, cardLayout } from './routeImage'
import { schematicLayout } from './schematicLayout'
import { drawSchematicCard } from './schematicImage'
import { SvgScene, escapeSvgXml, svgColor } from './svgScene'

const measurement = () => {
  const ctx = { font: '', textBaseline: 'alphabetic', textAlign: 'left', measureText(text: string) {
    return { width: [...text].length * 12, actualBoundingBoxLeft: 0, actualBoundingBoxRight: [...text].length * 12, actualBoundingBoxAscent: ctx.textBaseline === 'top' ? -3 : ctx.textBaseline === 'middle' ? 3 : 10, actualBoundingBoxDescent: 3 }
  } }
  return ctx as unknown as CanvasRenderingContext2D
}
const parse = (value: string) => new DOMParser().parseFromString(value, 'image/svg+xml')

describe('SVG vector scene', () => {
  it('records genuine editable paths/circles/text, preserving single-route geometry, colors, footer and original input', () => {
    const size = { width: 1200, height: 675 }, scene = new SvgScene(size, measurement()), card = cardLayout(size.width, size.height, 0, false)
    const route = { id: 'a', name: '도심 노선', color: '#d9485f', geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.1, 37]] as [number, number][] }, stations: [
      { id: 's1', name: '출발', coordinate: [127, 37] as [number, number], along: { segment: 0, t: 0 } },
      { id: 's2', name: '환승', coordinate: [127.1, 37] as [number, number], along: { segment: 0, t: 1 }, interchangeId: 'shared' },
    ] }
    const before = JSON.stringify(route), diagram = schematicLayout(route, { stations: [], lines: [] }, card.map, card.labelSize, text => text.length * 12)
    drawSchematicCard(scene.context, card, { routeName: route.name, color: route.color, stationCount: 2, lengthKm: 1 }, 'light', diagram)
    const xml = scene.serialize([{ family: 'body', weight: '45 920', data: 'd09GMg==', unicodeRange: 'U+20-7e' }]), doc = parse(xml)
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 1200 675')
    expect(doc.querySelectorAll('path').length).toBeGreaterThan(5)
    expect(doc.querySelectorAll('circle').length).toBeGreaterThanOrEqual(6)
    expect([...doc.querySelectorAll('text')].map(item => item.textContent)).toEqual(expect.arrayContaining(['도심 노선', '출발', '환승', '일반역', '환승역', '© OpenStreetMap contributors', SITE_NAME]))
    const start = /^M([-\d.]+) ([-\d.]+)/.exec(doc.querySelector(`path[stroke="#d9485f"]`)!.getAttribute('d')!)!
    // 본선은 시점 배지에서 시작해 첫 역을 지난다.
    expect(Number(start[1])).toBeCloseTo(diagram.stops[0].x, 6)
    expect(Number(start[2])).toBeCloseTo(diagram.terminals[0].y, 6)
    expect(doc.querySelectorAll('image,script,foreignObject')).toHaveLength(0)
    expect(xml).toContain('data:font/woff2;base64,d09GMg==')
    expect(doc.querySelector('metadata')!.textContent).toContain('PERMISSION & CONDITIONS')
    expect(doc.querySelector('metadata')!.textContent).toContain('https://www.seoul.go.kr/seoul/font.do')
    expect(JSON.stringify(route)).toBe(before)
  })
  it('escapes XML markup, quotes and invalid XML controls without creating executable elements or URLs', () => {
    const scene = new SvgScene({ width: 100, height: 100 }, measurement())
    const name = `한글 & <script onload="run()">'역'</script>\u0000\ud800`
    scene.fillText(name, 1, 2)
    const xml = scene.serialize(), doc = parse(xml)
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelector('text')!.textContent).toBe(`한글 & <script onload="run()">'역'</script>??`)
    expect(doc.querySelectorAll('script,[onload],foreignObject,image')).toHaveLength(0)
    expect(escapeSvgXml('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&apos;')
    expect(xml).not.toContain('\u0000')
  })
  it('converts text top/middle baselines with real text metrics and keeps font weight/family/anchor', () => {
    const scene = new SvgScene({ width: 100, height: 100 }, measurement())
    scene.font = `700 20px ${CARD_FONTS.body}`; scene.textBaseline = 'top'; scene.fillText('역', 10, 20)
    scene.textBaseline = 'middle'; scene.textAlign = 'center'; scene.fillText('역', 50, 50)
    const texts = [...parse(scene.serialize()).querySelectorAll('text')]
    expect(texts[0].getAttribute('y')).toBe('33')
    expect(texts[1].getAttribute('y')).toBe('57')
    expect(texts[1].getAttribute('text-anchor')).toBe('middle')
    expect(texts[0].getAttribute('font-weight')).toBe('700')
  })
  it('preserves clip save/restore, rounded quadratics, partial transfer-color arcs and dashed badges', () => {
    const scene = new SvgScene({ width: 100, height: 100 }, measurement())
    scene.save(); scene.beginPath(); scene.roundRect(1, 2, 90, 80, 5); scene.clip()
    scene.beginPath(); scene.arc(30, 40, 8, 0, Math.PI); scene.setLineDash([4, 3]); scene.stroke(); scene.restore()
    scene.fillText('범례', 2, 3)
    const doc = parse(scene.serialize()), path = doc.querySelector('g path')!
    expect(path.getAttribute('d')).toContain('A8 8 0 0 1 22 40')
    expect(path.getAttribute('stroke-dasharray')).toBe('4 3')
    expect(doc.querySelector('clipPath path')!.getAttribute('d')).toContain('Q91 2 91 7')
    expect(doc.querySelector('text')!.parentElement!.localName).toBe('svg')
  })
  it('rejects CSS/url injections and invalid numeric primitives', () => {
    const scene = new SvgScene({ width: 100, height: 100 }, measurement())
    for (const value of ['url(https://evil.test)', '#fff" onload="x', 'var(--x)', 'rgba(999,0,0,1)', 'red;fill:url(x)']) expect(() => { scene.fillStyle = value }).toThrow()
    expect(svgColor('rgba(255, 255, 255, 0.10)')).toBe('rgba(255,255,255,0.1)')
    expect(() => scene.lineTo(Infinity, 0)).toThrow()
    expect(() => { scene.font = '20px attacker' }).toThrow()
    expect(() => scene.serialize([{ family: 'body', weight: '45 920', data: '</style>' }])).toThrow()
  })
})
