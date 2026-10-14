import type { CardRaster } from './cardRaster'

/** 하나의 SVG 원본을 PNG 버퍼에 그린다. 이미지 decode의 늦은 완료에도 URL·이미지 참조가 남지 않는다. */
export function drawSvgRaster(blob: Blob, raster: CardRaster, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason ?? new DOMException('Aborted', 'AbortError')); return }
    let url: string | null = null, done = false
    const image = new Image()
    const finish = (error?: unknown) => {
      if (done) return
      done = true
      signal?.removeEventListener('abort', onAbort)
      image.onload = null; image.onerror = null; image.removeAttribute('src')
      if (url) URL.revokeObjectURL(url)
      error ? reject(error) : resolve()
    }
    const onAbort = () => finish(signal?.reason ?? new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', onAbort, { once: true })
    image.onload = () => {
      if (done) return
      try { raster.ctx.drawImage(image, 0, 0, raster.size.width, raster.size.height); finish() }
      catch (error) { finish(error) }
    }
    image.onerror = () => finish(Error('SVG 노선도를 이미지로 읽지 못했습니다.'))
    try { url = URL.createObjectURL(blob); image.src = url }
    catch (error) { finish(error) }
  })
}
