// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawSvgRaster } from './svgRaster'
import type { CardRaster } from './cardRaster'

let image: HTMLImageElement
const drawImage = vi.fn()
const raster = { size: { width: 1200, height: 675 }, ctx: { drawImage } } as unknown as CardRaster
const blob = new Blob(['<svg/>'], { type: 'image/svg+xml' })

beforeEach(() => {
  drawImage.mockReset()
  vi.stubGlobal('Image', function () { image = document.createElement('img'); return image })
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:railsketch-test'), revokeObjectURL: vi.fn() })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('SVG raster resource lifecycle', () => {
  it('draws the same SVG at logical dimensions then revokes its URL and clears handlers', async () => {
    const pending = drawSvgRaster(blob, raster)
    expect(URL.createObjectURL).toHaveBeenCalledWith(blob)
    const late = image.onload!
    image.dispatchEvent(new Event('load'))
    await pending
    expect(drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 1200, 675)
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:railsketch-test')
    expect(image.getAttribute('src')).toBeNull()
    expect(image.onload).toBeNull(); expect(image.onerror).toBeNull()
    late.call(image, new Event('load'))
    expect(drawImage).toHaveBeenCalledOnce()
  })
  it.each(['decode', 'drawing', 'url', 'src'])('cleans up after %s failure', async mode => {
    if (mode === 'url') vi.mocked(URL.createObjectURL).mockImplementation(() => { throw Error('url failure') })
    if (mode === 'src') vi.spyOn(HTMLImageElement.prototype, 'src', 'set').mockImplementation(() => { throw Error('src failure') })
    if (mode === 'drawing') drawImage.mockImplementation(() => { throw Error('drawing failure') })
    const pending = drawSvgRaster(blob, raster)
    const check = expect(pending).rejects.toThrow()
    if (mode === 'decode') image.dispatchEvent(new Event('error'))
    if (mode === 'drawing') image.dispatchEvent(new Event('load'))
    await check
    expect(image.onload).toBeNull(); expect(image.onerror).toBeNull()
    expect(image.getAttribute('src')).toBeNull()
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(mode === 'url' ? 0 : 1)
  })
  it('aborts active decoding, ignores late completion and never allocates a URL for pre-aborted input', async () => {
    const controller = new AbortController(), pending = drawSvgRaster(blob, raster, controller.signal)
    const late = image.onload!, check = expect(pending).rejects.toThrow('cancel decode')
    controller.abort(Error('cancel decode'))
    await check
    late.call(image, new Event('load'))
    expect(drawImage).not.toHaveBeenCalled()
    expect(URL.revokeObjectURL).toHaveBeenCalledOnce()
    await expect(drawSvgRaster(blob, raster, controller.signal)).rejects.toThrow('cancel decode')
    expect(URL.createObjectURL).toHaveBeenCalledOnce()
  })
})
