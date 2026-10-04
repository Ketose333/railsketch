import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Landing from './Landing'
import { VISUAL_TOKENS } from '../config'
import { decorativePunctuation, joinedSentences, textOf } from '../lib/koreanText'

const data = (name: string) => JSON.parse(readFileSync(new URL(`../../public/data/${name}.json`, import.meta.url), 'utf8'))
const base = import.meta.env.BASE_URL
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrastRatio = (foreground: string, background: string) => {
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('landing page (#63)', () => {
  it('computes the baseline scale from the static data at build time', () => {
    const coverage = data('coverage')
    expect(__BASELINE_STATS__).toEqual({ lines: data('rail-lines').length, stations: data('stations').length, tracks: data('track-segments').length, asOf: coverage.asOf, completeness: coverage.completeness })
  })
  it('renders the headline, three entry cards, the scale and a short notice', () => {
    const html = renderToStaticMarkup(<Landing/>)
    expect(html).toContain('<h1 id="landing-title">어떤 노선을 그려 볼까요?</h1>')
    expect(html).toContain(`href="${base}editor"`)
    expect(html).toContain(`href="${base}editor?open=saved"`)
    expect(html).toContain(`href="${base}data-sources"`)
    for (const title of ['새 노선 그리기', '저장한 작업 열기', '자료 범위와 출처']) expect(html).toContain(`<h2>${title}</h2>`)
    expect(html).toContain(__BASELINE_STATS__.stations.toLocaleString('ko-KR'))
    expect(html).toContain('조사 중')
    expect(html).toContain('교차 검토와 도로 따라가기는 참고용입니다.')
    expect(html).toContain('이 브라우저에만 저장')
    expect(html).not.toMatch(/베타|beta/i)
  })
  it('colours decorative entry icons with official Seoul metro 1, 2 and 3 line tokens', () => {
    const html = renderToStaticMarkup(<Landing/>)
    expect(html).toContain(`--feature-icon-color:${VISUAL_TOKENS.seoulMetro1}`)
    expect(html).toContain(`--feature-icon-color:${VISUAL_TOKENS.seoulMetro2}`)
    expect(html).toContain(`--feature-icon-color:${VISUAL_TOKENS.seoulMetro3}`)
  })
  it('keeps the Seoul line icons at 3:1 or better on their shared surface in both themes', () => {
    const html = renderToStaticMarkup(<Landing/>)
    expect(html).toContain(`--feature-icon-surface:${VISUAL_TOKENS.iconSurface}`)
    const lineColors = [VISUAL_TOKENS.seoulMetro1, VISUAL_TOKENS.seoulMetro2, VISUAL_TOKENS.seoulMetro3]
    for (const theme of ['dark', 'light']) {
      for (const color of lineColors) expect(contrastRatio(color, VISUAL_TOKENS.iconSurface), `${theme} ${color}`).toBeGreaterThanOrEqual(3)
    }
  })
  it('keeps decorative, internal or technical copy off the landing (#65)', () => {
    const text = textOf(renderToStaticMarkup(<Landing/>))
    for (const word of ['draft', '운행 서비스 수가 아닙니다', '스키마', 'schema', 'SHA', '전수성']) expect(text, word).not.toContain(word)
    // 사용 안내는 한두 문장이다.
    const notice = renderToStaticMarkup(<Landing/>).match(/<section class="landing-limits"[\s\S]*?<\/section>/)![0]
    expect(textOf(notice).match(/[.?!](?=\s|$)/g)!.length).toBeLessThanOrEqual(2)
  })
  it('keeps a space between sentences and phrases in the rendered text (#65)', () => {
    expect(joinedSentences(textOf(renderToStaticMarkup(<Landing/>)))).toEqual([])
  })
  it('uses no dashes or decorative middle dots in the landing copy (#65)', () => {
    expect(decorativePunctuation(textOf(renderToStaticMarkup(<Landing/>)))).toEqual([])
  })
  it('names the scale chip so it is not read as operating lines (#65)', () => {
    expect(renderToStaticMarkup(<Landing/>)).toContain('노선 항목')
  })
  it('uses the given numbers and drops the draft label only when the data says so', () => {
    const html = renderToStaticMarkup(<Landing stats={{ lines: 1, stations: 12345, tracks: 3, asOf: '2030-01-01', completeness: 'complete' }}/>)
    expect(html).toContain('12,345')
    expect(html).toContain('2030-01-01 기준')
    expect(html).not.toContain('landing-stat-draft')
  })
  it('fits one desktop screen: viewport-high shell with height-aware spacing (#65)', () => {
    const css = readFileSync(new URL('./landing.css', import.meta.url), 'utf8')
    const rule = (selector: string) => css.match(new RegExp(`(?:^|\n)${selector.replace('.', '\.')} \{([^}]*)\}`))?.[1] ?? ''
    expect(rule('.landing')).toContain('min-height: 100dvh')
    expect(rule('.landing-main')).toMatch(/flex: 1;.*justify-content: center/)
    for (const selector of ['.landing-hero', '.landing-card', '.landing-footer']) expect(rule(selector), selector).toMatch(/clamp\([^)]*vh/)
    expect(rule('.landing-hero h1')).toMatch(/font-size: clamp\([^;]*vh/)
    // 모바일만 세로 흐름(스크롤 허용)으로 바꾼다.
    expect(css).toMatch(/@media \(max-width: 900px\) \{[^@]*justify-content: flex-start/)
  })
  it('keeps the map engine and baseline loaders out of the landing entry', () => {
    for (const file of ['./Landing.tsx', './main.tsx', '../lib/site.ts']) {
      const source = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(source, file).not.toMatch(/from ['"](?:maplibre-gl|\.\.?\/(?:lib\/)?baseline)['"]|maplibre-gl\.css/)
    }
  })
})
