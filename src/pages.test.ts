import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('multi-page entries (#63)', () => {
  it('introduces the comparison question and describes the actual editor capabilities (#73)', () => {
    const landing = read('../index.html'), editor = read('../editor.html')
    expect(landing).toContain('<title>레일스케치 | 급행과 배차 대안 비교</title>')
    expect(landing).toContain('content="급행과 배차를 바꾸면 누구의 이동이 달라질까요? 노선을 그리고 같은 조건에서 통행시간과 필요한 편성을 비교하세요."')
    expect(editor).toContain('content="가상 철도 노선을 그리고 정차역과 배차를 바꿔 보세요. 여러 통행의 이동시간과 필요한 편성을 같은 조건에서 비교하는 레일스케치 편집기입니다."')
  })
  it('makes the landing the root page and moves the editor to editor.html (/editor)', () => {
    const landing = read('../index.html')
    const editor = read('../editor.html')
    expect(landing).toContain('src="/src/landing/main.tsx"')
    expect(landing).not.toContain('/src/main.tsx')
    expect(editor).toContain('src="/src/main.tsx"')
    expect(read('./main.tsx')).toContain("import 'maplibre-gl/dist/maplibre-gl.css'")
  })
  it('builds exactly the landing, editor and source pages from the Vite config', async () => {
    // 문자열 비교 대신 실제 설정 객체를 읽어 입력 페이지와 파일 존재를 확인한다.
    const { default: config } = await import('../vite.config')
    const input = config.build?.rollupOptions?.input as Record<string, string>
    expect(Object.keys(input).sort()).toEqual(['editor', 'index', 'sources'])
    const expected = { index: 'index.html', editor: 'editor.html', sources: 'data-sources.html' }
    for (const [key, file] of Object.entries(expected)) {
      expect(input[key].replace(/\\/g, '/').endsWith(`/${file}`), key).toBe(true)
      expect(existsSync(input[key]), input[key]).toBe(true)
    }
    expect(config.define?.__BASELINE_STATS__).toBe(JSON.stringify(__BASELINE_STATS__))
  })
  it('drops beta from page titles and preloads the display font with a swap fallback', () => {
    for (const page of ['../index.html', '../editor.html', '../data-sources.html', '../public/404.html']) {
      const html = read(page)
      expect(html.match(/<title>([^<]+)<\/title>/)?.[1], page).not.toMatch(/베타|beta/i)
    }
    // React로 그리는 대문·편집기는 글꼴 사용이 load 뒤라 preload 경고가 나므로, 정적 HTML인 출처 페이지만 미리 읽는다.
    for (const page of ['../index.html', '../editor.html']) expect(read(page), page).not.toContain('rel="preload"')
    expect(read('../data-sources.html')).toContain('href="/fonts/SeoulNamsanEB-ksx1001.woff2" as="font" type="font/woff2" crossorigin')
    const theme = read('./theme.css')
    expect(theme.match(/font-display: swap/g)).toHaveLength(2)
    expect(theme).toContain("--font-display: 'Seoul Namsan', var(--font-body)")
  })
  it('keeps MapLibre as its local native ESM so the page and worker reuse the same shared module', async () => {
    const { default: config } = await import('../vite.config')
    const rollup = config.build?.rollupOptions
    expect(rollup?.external).toContain('maplibre-gl')
    expect(rollup?.output).toMatchObject({ paths: { 'maplibre-gl': '/maplibre-gl.mjs' } })
    expect(config.build?.chunkSizeWarningLimit).toBeUndefined()
  })
  it('sends the 404 page to the landing and the editor', () => {
    const notFound = read('../public/404.html')
    expect(notFound).toContain('href="/"')
    expect(notFound).toContain('href="/editor"')
  })
})
