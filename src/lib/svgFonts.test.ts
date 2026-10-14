import { afterEach, describe, expect, it, vi } from 'vitest'
import { embedSvgFonts, requiredSvgFontSubsets, SVG_FONT_FILE_LIMIT } from './svgFonts'
import type { SvgText } from './svgScene'
const text = (value: string, family: 'body' | 'display' = 'body'): SvgText => ({ kind: 'text', text: value, family, size: 20, weight: family === 'display' ? 800 : 700, x: 0, y: 0, anchor: 'start' })
const woff = () => new Response(new Uint8Array([119, 79, 70, 50, 0]), { headers: { 'content-type': 'font/woff2' } })
afterEach(() => vi.restoreAllMocks())
describe('self-contained SVG fonts', () => {
  it('selects only matching installed Unicode subsets, including punctuation and Korean/ASCII', () => {
    const subsets = requiredSvgFontSubsets(['시청 A&B <역> "끝"'])
    expect(subsets.length).toBeGreaterThan(0)
    expect(subsets.length).toBeLessThan(12)
    expect(subsets.every(subset => subset.url.includes('PretendardVariable.subset.'))).toBe(true)
    expect(requiredSvgFontSubsets([''])).toEqual([])
  })
  it('embeds local WOFF2 subsets once plus display font, preserving variable weights', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => woff())
    const fonts = await embedSvgFonts([text('도심', 'display'), text('도심 시청 도심')])
    expect(fonts.filter(font => font.family === 'display')).toHaveLength(1)
    expect(fonts.filter(font => font.family === 'body').every(font => font.weight === '45 920' && font.unicodeRange)).toBe(true)
    expect(fonts.every(font => font.data.startsWith('d09GMg'))).toBe(true)
    expect(new Set(fetcher.mock.calls.map(call => call[0])).size).toBe(fetcher.mock.calls.length)
    expect(fetcher.mock.calls.some(call => call[0] === '/fonts/SeoulNamsanEB-ksx1001.woff2')).toBe(true)
  })
  it('rejects unsupported SVG glyphs with PNG fallback guidance while preserving existing PNG Unicode compatibility', async () => {
    expect(() => requiredSvgFontSubsets(['역🚉'])).toThrow('PNG를 선택해 주세요')
    expect(() => requiredSvgFontSubsets(['역🚉'], false)).not.toThrow()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => woff())
    await expect(embedSvgFonts([text('역🚉')], undefined, false)).resolves.toBeDefined()
  })
  it.each(['status', 'signature', 'size'])('fails atomically on bad font %s', async mode => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => mode === 'status' ? new Response('', { status: 404 }) : mode === 'signature' ? new Response('not a font') : new Response('wOF2', { headers: { 'content-length': String(SVG_FONT_FILE_LIMIT + 1) } }))
    await expect(embedSvgFonts([text('시청')])).rejects.toThrow('글꼴')
    expect(fetcher).toHaveBeenCalled()
  })
  it('enforces the actual streamed file limit even without a content-length header', async () => {
    const cancel = vi.fn(), bytes = new Uint8Array(SVG_FONT_FILE_LIMIT + 1)
    bytes.set([119, 79, 70, 50])
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(new ReadableStream({ start(controller) { controller.enqueue(bytes) }, cancel })))
    await expect(embedSvgFonts([text('A')])).rejects.toThrow('크기 상한')
    expect(cancel).toHaveBeenCalled()
  })
  it('forwards cancellation to every active local font request', async () => {
    const signals: AbortSignal[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      const signal = init!.signal!; signals.push(signal); signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    const controller = new AbortController(), pending = embedSvgFonts([text('시청 서울역')], controller.signal)
    const assertion = expect(pending).rejects.toThrow('cancel fonts')
    controller.abort(Error('cancel fonts'))
    await assertion
    expect(signals.length).toBeGreaterThan(0)
    expect(signals.every(signal => signal.aborted)).toBe(true)
  })
})
