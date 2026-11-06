import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import MobilePanelTabs, { visibleMobilePanel } from './MobilePanelTabs'

const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
const mobile = css.slice(css.indexOf('/* #89 좁은 화면'))
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const rule = (source: string, selector: string) => source.match(new RegExp(`(?:^|\\n)\\s*${escape(selector)} \\{([^}]*)\\}`))?.[1] ?? ''

describe('mobile one-panel switcher (#89)', () => {
  it('offers map, layers, my route and selection with the current one pressed', () => {
    const html = renderToStaticMarkup(<MobilePanelTabs value="route" onChange={() => {}} viewing={false} hasSelection={false}/>)
    expect([...html.matchAll(/<span>([^<]+)<\/span>/g)].map(match => match[1])).toEqual(['지도', '기준망', '내 노선', '선택'])
    expect(html.match(/aria-current="true"/g)).toHaveLength(1)
    expect(html).toMatch(/aria-current="true"[^>]*><svg[\s\S]*?<\/svg><span>내 노선<\/span>/)
    expect(html).not.toContain('mobile-tab-dot')
  })
  it('marks a pending selection and hides editing panels while viewing', () => {
    expect(renderToStaticMarkup(<MobilePanelTabs value="map" onChange={() => {}} viewing={false} hasSelection/>)).toContain('aria-label="선택한 항목 있음"')
    const viewing = renderToStaticMarkup(<MobilePanelTabs value="selection" onChange={() => {}} viewing hasSelection={false}/>)
    expect(viewing).not.toContain('내 노선')
    expect(viewing).toMatch(/aria-current="true"[^>]*><svg[\s\S]*?<\/svg><span>지도<\/span>/)
    expect(visibleMobilePanel('route', true)).toBe('map')
    expect(visibleMobilePanel('layers', true)).toBe('layers')
    expect(visibleMobilePanel('selection', false)).toBe('selection')
  })
  it('shows only the chosen panel over a map-first screen on narrow viewports', () => {
    expect(rule(css, '.mobile-panel-tabs, .selection-empty')).toContain('display: none')
    expect(rule(mobile, '.app-shell')).toContain('height: 100dvh')
    expect(rule(mobile, '.map-stage')).toContain('flex: 1')
    expect(rule(mobile, '.panel')).toContain('display: none')
    expect(mobile).toContain('.app-shell.mobile-layers .left-panel, .app-shell.mobile-route .right-panel, .app-shell.mobile-selection .right-panel { display: flex; }')
    expect(mobile).toContain('.app-shell.mobile-route .right-panel .inspector-selection { display: none; }')
    expect(mobile).toContain('.app-shell.mobile-selection .right-panel .panel-body > :not(.inspector-selection) { display: none; }')
    expect(rule(mobile, '.mobile-panel-tabs button')).toContain('min-height: 44px')
  })
})

describe('editor surfaces and type scale (#89)', () => {
  it('uses opaque panels without blur and 8 to 10px corners', () => {
    expect(css).not.toMatch(/backdrop-filter/)
    expect(css.match(/\.panel,\s*\.toolbar,\s*\.top-actions,\s*\.brand\s*\{([^}]*)\}/)![1]).toContain('background: var(--surface-solid)')
    for (const token of ['--panel-radius', '--chrome-radius']) expect(css).toContain(`${token}: 10px`)
    expect(css).toContain('--control-radius: 8px')
    expect(css).not.toMatch(/border-radius: (1[1-9]|2\d)px/)
  })
  it('sizes desktop tools at 44px, inputs at 16px and keeps copy at 13px or more outside badges', () => {
    expect(css).toContain('--control-height: 44px')
    expect(rule(css, '.tool')).toContain('height: var(--control-height)')
    for (const selector of ['.field-label input', '.station-search input', '.line-search input']) expect(rule(css, selector), selector).toContain('font-size: 16px')
    const sizes = [...css.matchAll(/font-size: ([0-9.]+)px/g)].map(match => Number(match[1]))
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12)
    // 12px는 원·알약 안의 배지 글자와 지도 저작권 표기만 쓴다.
    const twelve = [...css.matchAll(/(?:^|\n)\s*([^{}\n]+?)\s*\{[^}]*font-size: 12px/g)].map(match => match[1])
    expect(twelve.length).toBeGreaterThan(0)
    for (const selector of twelve) expect(selector).toMatch(/badge|station-number|eyebrow|count-pill|layer-toggle em|mode-heading|solo-tag|ctrl-attrib|^ {2}color/)
  })
})
