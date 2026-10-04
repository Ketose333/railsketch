import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import BrandHeader from './BrandHeader'

describe('editor brand header', () => {
    const html = renderToStaticMarkup(<BrandHeader/>)
    expect(html).toContain(`href="${import.meta.env.BASE_URL}"`)
    expect(html).toContain('대문으로 가기')
    expect(html).not.toMatch(/(?<![-\w])hidden\b/)
    expect(html).not.toMatch(/베타|beta/i)
  })
  it('drops the source page link from the editor header', () => {
    const html = renderToStaticMarkup(<BrandHeader/>)
    expect(html).not.toContain('자료 범위')
    expect(html).not.toContain('data-sources')
    expect(html).not.toContain('source-link')
  })
  it('keeps the OpenStreetMap attribution control on the editor map (ODbL)', () => {
    const source = readFileSync(new URL('./MapCanvas.tsx', import.meta.url), 'utf8')
  })
})
