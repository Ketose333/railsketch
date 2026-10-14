import { MAX_IMAGE_SIDE, type Size } from './routeImage'

export type CardRasterPlan = { size: Size; scale: number; renderSize: Size }
export type CardRaster = CardRasterPlan & { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }

/** 최종 규격은 그대로 두고 4096px 안에서 최대 3배 정수 배율로 그린다. */
export function cardRasterPlan(size: Size): CardRasterPlan {
  if (![size.width, size.height].every(value => Number.isSafeInteger(value) && value > 0 && value <= MAX_IMAGE_SIDE)) throw Error('이미지 크기가 지원 범위를 벗어났습니다.')
  const scale = Math.max(1, Math.min(3, Math.floor(MAX_IMAGE_SIDE / Math.max(size.width, size.height))))
  return { size: { ...size }, scale, renderSize: { width: size.width * scale, height: size.height * scale } }
}

/** 분리된 캔버스도 backing store를 즉시 해제한다. 인코딩의 늦은 결과는 호출자가 버린다. */
export function releaseCardCanvas(canvas: HTMLCanvasElement | null | undefined) {
  if (!canvas) return
  canvas.width = 0
  canvas.height = 0
}

export function smoothCardContext(ctx: CanvasRenderingContext2D) {
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
}

/** 도형·텍스트·배치 계산은 원래 좌표를 쓰고 캔버스 변환만 정수 배율로 올린다. */
export function createCardRaster(size: Size): CardRaster {
  const plan = cardRasterPlan(size)
  const canvas = document.createElement('canvas')
  try {
    canvas.width = plan.renderSize.width
    canvas.height = plan.renderSize.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('이미지 캔버스를 만들지 못했습니다.')
    ctx.setTransform(plan.scale, 0, 0, plan.scale, 0, 0)
    smoothCardContext(ctx)
    return { ...plan, canvas, ctx }
  } catch (error) { releaseCardCanvas(canvas); throw error }
}

/** 높은 해상도로 그린 카드를 한 번만 최종 PNG 규격으로 축소한다. 이미 1배면 복사하지 않는다. */
export function downsampleCardRaster(raster: CardRaster): HTMLCanvasElement {
  if (raster.scale === 1) return raster.canvas
  const canvas = document.createElement('canvas')
  try {
    canvas.width = raster.size.width
    canvas.height = raster.size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('이미지 캔버스를 만들지 못했습니다.')
    smoothCardContext(ctx)
    ctx.drawImage(raster.canvas, 0, 0, raster.renderSize.width, raster.renderSize.height, 0, 0, raster.size.width, raster.size.height)
    return canvas
  } catch (error) { releaseCardCanvas(canvas); throw error }
}

/** 배율을 올려도 지도 CSS 크기와 선 굵기는 그대로이며, 결과 점은 다시 카드 좌표로 돌린다. */
export function cardRasterMapSettings(size: Size, pixelRatio: number, scale: number): { size: Size; pixelRatio: number } {
  return { size: { width: size.width * scale, height: size.height * scale }, pixelRatio: pixelRatio * scale }
}

export const cardRasterPoint = (point: { x: number; y: number }, scale: number) => ({ x: point.x / scale, y: point.y / scale })
