import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import Landing from './Landing'
import { VISUAL_TOKENS } from '../config'
import { decorativePunctuation, joinedSentences, textOf } from '../lib/koreanText'

const base = import.meta.env.BASE_URL
describe('landing page', () => {
    const html = renderToStaticMarkup(<Landing/>)
    expect(html).toContain('<h1 id="landing-title">어떤 노선을 그려 볼까요?</h1>')
    expect(html).toContain(`href="${base}editor"`)
    expect(html).toContain(`href="${base}editor?open=saved"`)
    expect(html).toContain(`href="${base}data-sources"`)
    for (const title of ['새 노선 그리기', '저장한 작업 열기', '자료 범위와 출처']) expect(html).toContain(`<h2>${title}</h2>`)
    expect(html).toContain('교차 검토와 도로 따라가기는 참고용입니다.')
    expect(html).not.toMatch(/베타|beta/i)
  })
  it('colours decorative entry icons with official Seoul metro 1, 2 and 3 line tokens', () => {
    const html = renderToStaticMarkup(<Landing/>)
  })
    const html = renderToStaticMarkup(<Landing/>)
    for (const theme of ['dark', 'light']) {
      }
  })
  it('keeps decorative, internal or technical copy off the landing', () => {
    const text = textOf(renderToStaticMarkup(<Landing/>))
    for (const word of ['draft', '운행 서비스 수가 아닙니다', '스키마', 'schema', 'SHA', '전수성']) expect(text, word).not.toContain(word)
    // 사용 안내는 한두 문장이다.
    const notice = renderToStaticMarkup(<Landing/>).match(/<section class="landing-limits"[\s\S]*?<\/section>/)![0]
    expect(textOf(notice).match(/[.?!](?=\s|$)/g)!.length).toBeLessThanOrEqual(2)
  })
  it('keeps a space between sentences and phrases in the rendered text', () => {
    expect(joinedSentences(textOf(renderToStaticMarkup(<Landing/>)))).toEqual([])
  })
  it('uses no dashes or decorative middle dots in the landing copy', () => {
    expect(decorativePunctuation(textOf(renderToStaticMarkup(<Landing/>)))).toEqual([])
  })
  it('fits one desktop screen: viewport-high shell with height-aware spacing', () => {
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
