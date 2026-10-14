import { describe, expect, it } from 'vitest'
import { cardRasterMapSettings, cardRasterPlan, cardRasterPoint } from './cardRaster'
import { canvasCssSize, mapPointToImage } from './routeImageExport'

describe('card supersampling resolution', () => {
  it.each([
    [{ width: 1200, height: 675 }, 3, { width: 3600, height: 2025 }],
    [{ width: 1080, height: 1350 }, 3, { width: 3240, height: 4050 }],
    [{ width: 2000, height: 1000 }, 2, { width: 4000, height: 2000 }],
    [{ width: 2048, height: 1024 }, 2, { width: 4096, height: 2048 }],
    [{ width: 2732, height: 1536 }, 1, { width: 2732, height: 1536 }],
    [{ width: 4096, height: 2185 }, 1, { width: 4096, height: 2185 }],
  ])('keeps the final size while fitting an integer raster within 4096px (%o)', (size, scale, renderSize) => {
    const plan = cardRasterPlan(size)
    expect(plan).toEqual({ size, scale, renderSize })
    expect(Number.isInteger(plan.scale)).toBe(true)
    expect(Math.max(plan.renderSize.width, plan.renderSize.height)).toBeLessThanOrEqual(4096)
  })

  it('rejects invalid canvas dimensions before allocation', () => {
    for (const size of [{ width: 0, height: 600 }, { width: 600.5, height: 400 }, { width: 4097, height: 2048 }, { width: NaN, height: 400 }]) expect(() => cardRasterPlan(size)).toThrow('지원 범위')
  })

  it('keeps the map CSS viewport and rendered station centers aligned after 3x capture and final downsampling', () => {
    const logical = { width: 1000, height: 700 }, pixelRatio = 1.37, scale = 3
    const settings = cardRasterMapSettings(logical, pixelRatio, scale)
    expect(settings.size.width / settings.pixelRatio).toBeCloseTo(logical.width / pixelRatio, 9)
    expect(settings.size.height / settings.pixelRatio).toBeCloseTo(logical.height / pixelRatio, 9)
    const buffer = { width: Math.ceil(730 * settings.pixelRatio), height: Math.ceil(511 * settings.pixelRatio) }
    const actualCss = canvasCssSize(buffer, settings.pixelRatio, { width: logical.width / pixelRatio, height: logical.height / pixelRatio })
    for (const point of [{ x: 0, y: 0 }, { x: 365, y: 255.5 }, { x: 730, y: 511 }, { x: 123.4, y: 456.7 }]) {
      const label = cardRasterPoint(mapPointToImage(point, actualCss, settings.size), scale)
      // 지도 원은 CSS 점 × 캡처 배율로 그려지고 마지막 축소는 logical / buffer 비율을 쓴다.
      const finalStationCenter = { x: point.x * settings.pixelRatio * logical.width / buffer.width, y: point.y * settings.pixelRatio * logical.height / buffer.height }
      expect(label.x).toBeCloseTo(finalStationCenter.x, 9)
      expect(label.y).toBeCloseTo(finalStationCenter.y, 9)
    }
  })
})
