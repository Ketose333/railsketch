import { CARD_FONTS, type Size } from './routeImage'
import pretendardLicense from './LICENSE-Pretendard.txt?raw'

type Shape = { kind: 'path'; d: string } | { kind: 'circle'; x: number; y: number; radius: number }
type Paint = { fill: string; stroke: string; width: number; cap: string; join: string; dash: number[] }
export type SvgText = { kind: 'text'; text: string; x: number; y: number; size: number; weight: number; family: 'display' | 'body'; anchor: 'start' | 'middle' | 'end' }
type Element = (Shape | SvgText) & Paint & { clips: number[] }
export type SvgFont = { family: 'display' | 'body'; weight: string; data: string; unicodeRange?: string }
type State = { fillStyle: string; strokeStyle: string; font: string; textBaseline: CanvasTextBaseline; textAlign: CanvasTextAlign; lineWidth: number; lineCap: CanvasLineCap; lineJoin: CanvasLineJoin; dash: number[]; clips: number[] }
const INITIAL: State = { fillStyle: '#000000', strokeStyle: '#000000', font: `500 10px ${CARD_FONTS.body}`, textBaseline: 'alphabetic', textAlign: 'left', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', dash: [], clips: [] }
const n = (value: number) => { if (!Number.isFinite(value) || Math.abs(value) > 1e7) throw Error('SVG 도형 좌표가 지원 범위를 벗어났습니다.'); return String(Math.round(value * 1e6) / 1e6) }

/** XML 1.0에 없는 제어문자·홀로 남은 surrogate는 대체하고, 사용자 문자열은 텍스트로만 넣는다. */
export function svgText(value: string): string {
  return [...value].map(char => {
    const point = char.codePointAt(0)!
    return point < 32 && ![9, 10, 13].includes(point) || point >= 0xd800 && point <= 0xdfff || point === 0xfffe || point === 0xffff ? '?' : char
  }).join('').replace(/[\t\n\r]/g, ' ')
}
export const escapeSvgXml = (value: string) => svgText(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!)

/** 사용자 색과 내부 테마의 숫자 rgba만 허용한다. CSS URL·변수·임의 선언은 지원하지 않는다. */
export function svgColor(value: string): string {
  if (/^#[\da-f]{6}$/i.test(value)) return value
  const rgba = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\)$/.exec(value)
  if (rgba && rgba.slice(1, 4).every(channel => Number(channel) <= 255)) return `rgba(${rgba.slice(1).map(Number).join(',')})`
  throw Error('SVG에 지원하지 않는 색상이 있습니다.')
}

function font(value: string) {
  const match = /^(\d{3}) (\d+(?:\.\d+)?)px (.+)$/.exec(value)
  if (!match || (match[3] !== CARD_FONTS.display && match[3] !== CARD_FONTS.body) || Number(match[1]) < 100 || Number(match[1]) > 900) throw Error('SVG 글꼴이 지원 범위를 벗어났습니다.')
  return { size: Number(match[2]), weight: Number(match[1]), family: match[3] === CARD_FONTS.display ? 'display' as const : 'body' as const }
}

/** 기존 배치·그리기 함수의 primitive를 SVG 장면으로 기록한다. 측정에만 브라우저 캔버스를 사용한다. */
export class SvgScene {
  private state = { ...INITIAL, dash: [], clips: [] } as State
  private stack: State[] = []
  private path = ''
  private circle: Extract<Shape, { kind: 'circle' }> | null = null
  private cursor: { x: number; y: number } | null = null
  private elements: Element[] = []
  private clips: Shape[] = []
  constructor(readonly size: Size, private readonly measurement: CanvasRenderingContext2D) {}
  get context(): CanvasRenderingContext2D { return this as unknown as CanvasRenderingContext2D }
  get texts(): SvgText[] { return this.elements.filter((element): element is SvgText & Element => element.kind === 'text') }
  get fillStyle() { return this.state.fillStyle } set fillStyle(value: string) { this.state.fillStyle = svgColor(value) }
  get strokeStyle() { return this.state.strokeStyle } set strokeStyle(value: string) { this.state.strokeStyle = svgColor(value) }
  get font() { return this.state.font } set font(value: string) { font(value); this.state.font = value }
  get textBaseline() { return this.state.textBaseline } set textBaseline(value: CanvasTextBaseline) { this.state.textBaseline = value }
  get textAlign() { return this.state.textAlign } set textAlign(value: CanvasTextAlign) { this.state.textAlign = value }
  get lineWidth() { return this.state.lineWidth } set lineWidth(value: number) { n(value); if (value < 0) throw Error('잘못된 SVG 선 두께입니다.'); this.state.lineWidth = value }
  get lineCap() { return this.state.lineCap } set lineCap(value: CanvasLineCap) { if (!['butt', 'round', 'square'].includes(value)) throw Error('잘못된 SVG 선 끝입니다.'); this.state.lineCap = value }
  get lineJoin() { return this.state.lineJoin } set lineJoin(value: CanvasLineJoin) { if (!['miter', 'round', 'bevel'].includes(value)) throw Error('잘못된 SVG 선 모서리입니다.'); this.state.lineJoin = value }
  save() { this.stack.push({ ...this.state, dash: [...this.state.dash], clips: [...this.state.clips] }) }
  restore() { this.state = this.stack.pop() ?? this.state }
  setLineDash(values: number[]) { values.forEach(value => { n(value); if (value < 0) throw Error('잘못된 SVG 점선입니다.') }); this.state.dash = [...values] }
  beginPath() { this.path = ''; this.circle = null; this.cursor = null }
  moveTo(x: number, y: number) { this.path += `M${n(x)} ${n(y)}`; this.circle = null; this.cursor = { x, y } }
  lineTo(x: number, y: number) { if (!this.cursor) this.moveTo(x, y); else { this.path += `L${n(x)} ${n(y)}`; this.cursor = { x, y }; this.circle = null } }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) { this.path += `Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`; this.cursor = { x, y }; this.circle = null }
  closePath() { this.path += 'Z'; this.circle = null }
  arc(x: number, y: number, radius: number, start: number, end: number, counterclockwise = false) {
    if (radius < 0) throw Error('잘못된 SVG 역 반지름입니다.')
    const full = Math.abs(end - start) >= Math.PI * 2 - 1e-9, isolated = !this.path
    const first = { x: x + radius * Math.cos(start), y: y + radius * Math.sin(start) }
    if (this.cursor) this.lineTo(first.x, first.y); else this.moveTo(first.x, first.y)
    const sweep = counterclockwise ? 0 : 1
    if (full) {
      this.path += `A${n(radius)} ${n(radius)} 0 1 ${sweep} ${n(x - radius * Math.cos(start))} ${n(y - radius * Math.sin(start))}A${n(radius)} ${n(radius)} 0 1 ${sweep} ${n(first.x)} ${n(first.y)}`
      if (isolated) this.circle = { kind: 'circle', x, y, radius }
      this.cursor = first
    } else {
      let angle = (end - start) % (Math.PI * 2)
      if (counterclockwise && angle > 0) angle -= Math.PI * 2
      if (!counterclockwise && angle < 0) angle += Math.PI * 2
      const last = { x: x + radius * Math.cos(end), y: y + radius * Math.sin(end) }
      if (Math.abs(angle) > 1e-9) this.path += `A${n(radius)} ${n(radius)} 0 ${Math.abs(angle) > Math.PI ? 1 : 0} ${sweep} ${n(last.x)} ${n(last.y)}`
      this.cursor = last
    }
  }
  roundRect(x: number, y: number, width: number, height: number, radius: number) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2))
    this.moveTo(x + r, y); this.lineTo(x + width - r, y); this.quadraticCurveTo(x + width, y, x + width, y + r)
    this.lineTo(x + width, y + height - r); this.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
    this.lineTo(x + r, y + height); this.quadraticCurveTo(x, y + height, x, y + height - r)
    this.lineTo(x, y + r); this.quadraticCurveTo(x, y, x + r, y); this.closePath()
  }
  private shape(): Shape { return this.circle ?? { kind: 'path', d: this.path } }
  private add(shape: Shape | SvgText, stroke: boolean) {
    if (this.elements.length >= 100000) throw Error('SVG 도형이 너무 많아 이 노선도를 만들 수 없습니다.')
    this.elements.push({ ...shape, fill: stroke ? 'none' : this.fillStyle, stroke: stroke ? this.strokeStyle : 'none', width: this.lineWidth, cap: this.lineCap, join: this.lineJoin, dash: [...this.state.dash], clips: [...this.state.clips] })
  }
  fill() { this.add(this.shape(), false) }
  stroke() { this.add(this.shape(), true) }
  clip() { this.state.clips.push(this.clips.length); this.clips.push(this.shape()) }
  fillRect(x: number, y: number, width: number, height: number) { this.add({ kind: 'path', d: `M${n(x)} ${n(y)}h${n(width)}v${n(height)}h${n(-width)}Z` }, false) }
  measureText(text: string): TextMetrics {
    this.measurement.font = this.font; this.measurement.textAlign = this.textAlign; this.measurement.textBaseline = this.textBaseline
    return this.measurement.measureText(svgText(text))
  }
  private text(text: string, x: number, y: number, stroke: boolean) {
    const parsed = font(this.font), clean = svgText(text)
    n(x); n(y)
    // SVG는 alphabetic baseline으로 고정하고 캔버스가 실측한 baseline 차이만 이동한다.
    const measured = this.measureText(clean)
    this.measurement.textBaseline = 'alphabetic'
    const alphabetic = this.measurement.measureText(clean)
    const offset = Number.isFinite(alphabetic.actualBoundingBoxAscent) && Number.isFinite(measured.actualBoundingBoxAscent)
      ? alphabetic.actualBoundingBoxAscent - measured.actualBoundingBoxAscent
      : this.textBaseline === 'top' ? parsed.size * .82 : this.textBaseline === 'middle' ? parsed.size * .3 : 0
    this.add({ kind: 'text', text: clean, x, y: y + offset, ...parsed, anchor: ['right', 'end'].includes(this.textAlign) ? 'end' : this.textAlign === 'center' ? 'middle' : 'start' }, stroke)
  }
  fillText(text: string, x: number, y: number) { this.text(text, x, y, false) }
  strokeText(text: string, x: number, y: number) { this.text(text, x, y, true) }
  serialize(fonts: SvgFont[] = []): string {
    const shape = (item: Shape) => item.kind === 'circle' ? `circle cx="${n(item.x)}" cy="${n(item.y)}" r="${n(item.radius)}"` : `path d="${item.d}"`
    const styles = fonts.map(item => {
      if (!/^[A-Za-z\d+/]*={0,2}$/.test(item.data) || !/^(?:800|45 920)$/.test(item.weight) || item.unicodeRange && !/^U\+[\da-f?, +\-U]+$/i.test(item.unicodeRange)) throw Error('SVG 글꼴 자료가 올바르지 않습니다.')
      return `@font-face{font-family:'${item.family === 'display' ? 'RailSketch Display' : 'RailSketch Body'}';font-style:normal;font-weight:${item.weight};src:url(data:font/woff2;base64,${item.data}) format('woff2');${item.unicodeRange ? `unicode-range:${item.unicodeRange};` : ''}}`
    }).join('')
    const definitions = this.clips.map((item, index) => `<clipPath id="rail-clip-${index}"><${shape(item)}/></clipPath>`).join('')
    const elements = this.elements.map(item => {
      const paint = `fill="${item.fill}" stroke="${item.stroke}" stroke-width="${n(item.width)}" stroke-linecap="${item.cap}" stroke-linejoin="${item.join}"${item.dash.length ? ` stroke-dasharray="${item.dash.map(n).join(' ')}"` : ''}`
      let element = item.kind === 'text'
        ? `<text x="${n(item.x)}" y="${n(item.y)}" font-family="${item.family === 'display' ? 'RailSketch Display, ' : ''}RailSketch Body, Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" font-size="${n(item.size)}" font-weight="${item.weight}" text-anchor="${item.anchor}" xml:space="preserve" ${paint}>${escapeSvgXml(item.text)}</text>`
        : `<${shape(item)} ${paint}/>`
      for (const clip of item.clips) element = `<g clip-path="url(#rail-clip-${clip})">${element}</g>`
      return element
    }).join('')
    const licenses = `RailSketch. Seoul Namsan © 2018 Seoul Metropolitan Government, Font designed by Type4Design CO., LTD. Source: https://www.seoul.go.kr/seoul/font.do . KOGL type 1: https://www.kogl.or.kr/info/licenseType1.do . Subset WOFF2 for preview/print embedding in this document; do not redistribute font files separately. Pretendard © 2023 Kil Hyung-jin. Source: https://github.com/orioncactus/pretendard .\n${pretendardLicense}`
    return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${n(this.size.width)}" height="${n(this.size.height)}" viewBox="0 0 ${n(this.size.width)} ${n(this.size.height)}"><metadata>${escapeSvgXml(licenses)}</metadata><defs><style>${styles}</style>${definitions}</defs>${elements}</svg>`
  }
}
