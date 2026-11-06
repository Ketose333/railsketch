import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import BrandHeader from './BrandHeader'

describe('editor brand header', () => {
  it('links the wordmark home without showing an internal data-status badge', () => {
    const html = renderToStaticMarkup(<BrandHeader/>)
    expect(html).toContain(`href="${import.meta.env.BASE_URL}"`)
    expect(html).toContain('대문으로 가기')
    expect(html).not.toContain('자료 조사 중')
    expect(html).not.toMatch(/(?<![-\w])hidden\b/)
    expect(html).not.toMatch(/베타|beta/i)
  })
  it('drops the source page link from the editor header (#65)', () => {
    const html = renderToStaticMarkup(<BrandHeader/>)
    expect(html).not.toContain('자료 범위')
    expect(html).not.toContain('data-sources')
    expect(html).not.toContain('source-link')
  })
  it('keeps the OpenStreetMap attribution control on the editor map (ODbL)', () => {
    const source = readFileSync(new URL('./MapCanvas.tsx', import.meta.url), 'utf8')
    expect(source).toContain('new OneLineAttribution(EDITOR_MAP_ATTRIBUTION)')
  })
  it('keeps every required map credit once on one attribution line (#101)', async () => {
    const { EDITOR_MAP_ATTRIBUTION } = await import('../lib/theme')
    for (const text of ['OpenFreeMap', '© OpenMapTiles', '© OpenStreetMap contributors', 'ODbL']) expect(EDITOR_MAP_ATTRIBUTION.split(text)).toHaveLength(2)
    expect(EDITOR_MAP_ATTRIBUTION).not.toContain('<br')
    expect(EDITOR_MAP_ATTRIBUTION).not.toContain('Data from')
  })
  it('uses the shared rail line 1 branding token in the editor and source page', () => {
    const editorCss = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
    const sourceCss = readFileSync(new URL('../sources/sources.css', import.meta.url), 'utf8')
    expect(editorCss).toMatch(/\.brand-mark\s*\{[^}]*background:\s*var\(--rail-line-1\)/)
    expect(sourceCss).toMatch(/\.sources-mark\s*\{[^}]*background:\s*var\(--rail-line-1\)/)
  })
})
