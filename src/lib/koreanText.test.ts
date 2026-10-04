import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decorativePunctuation, joinedSentences, textOf } from './koreanText'

describe('joined Korean sentences detector (#65)', () => {
  it('finds missing spaces between sentences and phrases', () => {
    expect(joinedSentences('운행 서비스 수가 아닙니다.조사 중인 자료')).toHaveLength(1)
    expect(joinedSentences('운행 서비스 수가 아닙니다조사 중인 자료')).toHaveLength(1)
    expect(joinedSentences('직접 그리고,기존 선로')).toHaveLength(1)
    expect(joinedSentences('브라우저에 저장JSON으로 백업')).toHaveLength(1)
    expect(joinedSentences('JSON으로 백업, OpenStreetMap 출처, OSM(ODbL)')).toEqual([])
    expect(joinedSentences('저장되니 백업하세요다음')).toHaveLength(1)
    expect(joinedSentences('아닙니다. 조사 중인 자료 · 9,726개 · 다양한 노선 · 2.5km')).toEqual([])
  })
  it('reads inline text like textContent and splits block elements onto lines', () => {
    expect(textOf('<p><span>아닙니다.</span><span>조사</span></p>')).toBe('\n아닙니다.조사\n')
    expect(joinedSentences(textOf('<p>않습니다.</p><footer>서울특별시</footer>'))).toEqual([])
  })
  it('keeps sentences apart on the static source page', () => {
    const html = readFileSync(new URL('../../data-sources.html', import.meta.url), 'utf8')
    const body = html.slice(html.indexOf('<body'), html.indexOf('</body>'))
    const text = textOf(body)
    expect(text.length).toBeGreaterThan(1000)
    expect(joinedSentences(text)).toEqual([])
  })
})

describe('decorative punctuation in fixed UI copy (#65)', () => {
  it('flags dashes and middle dots outside the allow list', () => {
    expect(decorativePunctuation('자료 범위·출처 — 안내 – 끝')).toHaveLength(3)
    expect(decorativePunctuation('공식 노선명 경의·중앙선', ['경의·중앙선'])).toEqual([])
  })
  it('keeps the static source page free of dashes and decorative middle dots', () => {
    const html = readFileSync(new URL('../../data-sources.html', import.meta.url), 'utf8')
    const body = textOf(html.slice(html.indexOf('<body'), html.indexOf('</body>')))
    const head = textOf(html.slice(html.indexOf('<title>'), html.indexOf('</title>')))
    const description = html.match(/<meta name="description" content="([^"]*)"/)![1]
    const railLines = JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as { name: string }[]
    const officialLineNames = railLines.map(line => line.name)
    expect(decorativePunctuation([body, head, description].join(' '), officialLineNames)).toEqual([])
  })
  it('keeps the 404 page and page metadata free of them', () => {
    for (const file of ['../../public/404.html', '../../index.html', '../../editor.html']) {
      const html = readFileSync(new URL(file, import.meta.url), 'utf8')
      expect(decorativePunctuation(textOf(html.replace(/<script[\s\S]*?<\/script>/g, '')) + (html.match(/content="([^"]*)"/g) ?? []).join(' ')), file).toEqual([])
    }
  })
})
