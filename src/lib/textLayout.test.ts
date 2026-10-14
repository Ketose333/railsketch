import { describe, expect, it } from 'vitest'
import { stationTextPosition, textBoxPosition } from './textLayout'

describe('consistent text row alignment', () => {
  const box = { x: 100, y: 50, width: 200, height: 28 }
  it('aligns actual left ink and vertically centers ink instead of depending on top baseline leading', () => {
    const ctx = { measureText: () => ({ width: 60, actualBoundingBoxLeft: 2, actualBoundingBoxRight: 58, actualBoundingBoxAscent: 14, actualBoundingBoxDescent: 4 }) } as unknown as CanvasRenderingContext2D
    const position = textBoxPosition(ctx, '시청', box, 20)
    expect(position.x - 2).toBe(box.x)
    expect((position.y - 14 + position.y + 4) / 2).toBe(box.y + box.height / 2)
  })
  it('supports negative bearings and missing metrics without changing font or text', () => {
    const ctx = { measureText: () => ({ width: 60, actualBoundingBoxLeft: -1, actualBoundingBoxAscent: NaN, actualBoundingBoxDescent: Infinity }) } as unknown as CanvasRenderingContext2D
    expect(textBoxPosition(ctx, '역', box, 20)).toEqual({ x: 99, y: 70 })
  })
  it('keeps identical ink clearance on every side of a station despite different glyph bearings and leading', () => {
    const ctx = { measureText: () => ({ width: 50, actualBoundingBoxLeft: 2, actualBoundingBoxRight: 45, actualBoundingBoxAscent: 14, actualBoundingBoxDescent: 4 }) } as unknown as CanvasRenderingContext2D
    const point = { x: 100, y: 100 }, gap = 12, extent = 10
    const above = { x: 75, y: 50, width: 50, height: 28 }, below = { ...above, y: 122 }
    const left = { x: 28, y: 86, width: 50, height: 28 }, right = { ...left, x: 122 }
    const a = stationTextPosition(ctx, '역', above, point, 20), b = stationTextPosition(ctx, '역', below, point, 20)
    const l = stationTextPosition(ctx, '역', left, point, 20), r = stationTextPosition(ctx, '역', right, point, 20)
    expect(point.y - extent - (a.y + 4)).toBe(gap)
    expect(b.y - 14 - point.y - extent).toBe(gap)
    expect(point.x - extent - (l.x + 45)).toBe(gap)
    expect(r.x - 2 - point.x - extent).toBe(gap)
  })
})
