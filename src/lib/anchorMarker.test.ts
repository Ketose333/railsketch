import { describe, expect, it, vi } from 'vitest'
import { ANCHOR_MARKER_ID, ANCHOR_MARKER_PIXEL_RATIO, anchorMarkerImage, refreshAnchorMarker } from './anchorMarker'

const pixel = (image: ReturnType<typeof anchorMarkerImage>, x: number, y: number) => [...image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)]
describe('local square anchor image', () => {
  it('paints straight square corners, a route-colored border and a white center at 2x resolution', () => {
    const image = anchorMarkerImage('#168a68')
    expect(ANCHOR_MARKER_PIXEL_RATIO).toBe(2)
    expect(image.width).toBe(36)
    expect(image.height).toBe(36)
    expect(image.data).toBeInstanceOf(Uint8Array)
    expect(image.data).toHaveLength(image.width * image.height * 4)
    expect(pixel(image, 0, 0)).toEqual([0, 0, 0, 0])
    for (const [x, y] of [[2, 2], [33, 2], [2, 33], [33, 33], [17, 2], [2, 17]]) expect(pixel(image, x, y)).toEqual([22, 138, 104, 255])
    expect(pixel(image, 17, 17)).toEqual([255, 255, 255, 255])
    expect(pixel(image, 7, 17)).toEqual([22, 138, 104, 255])
    expect(pixel(image, 8, 17)).toEqual([255, 255, 255, 255])
    expect(() => anchorMarkerImage('url(https://example.org/image)')).toThrow('#RRGGBB')
  })
  it('adds one fixed image, updates only changed colors and recreates it after style reload', () => {
    const images = new Map<string, ReturnType<typeof anchorMarkerImage>>()
    const map = {
      hasImage: (id: string) => images.has(id),
      addImage: vi.fn((id: string, image: ReturnType<typeof anchorMarkerImage>, _options: { pixelRatio: number }) => { images.set(id, image) }),
      updateImage: vi.fn((id: string, image: ReturnType<typeof anchorMarkerImage>) => { images.set(id, image) }),
    }
    refreshAnchorMarker(map, '#004a85')
    refreshAnchorMarker(map, '#004A85')
    expect(map.addImage).toHaveBeenCalledTimes(1)
    expect(map.addImage).toHaveBeenCalledWith(ANCHOR_MARKER_ID, expect.objectContaining({ width: 36, height: 36 }), { pixelRatio: 2 })
    expect(map.updateImage).not.toHaveBeenCalled()
    refreshAnchorMarker(map, '#D9485F')
    expect(map.updateImage).toHaveBeenCalledTimes(1)
    expect(images.size).toBe(1)
    expect(pixel(images.get(ANCHOR_MARKER_ID)!, 2, 2)).toEqual([217, 72, 95, 255])
    images.clear()
    refreshAnchorMarker(map, '#D9485F')
    expect(map.addImage).toHaveBeenCalledTimes(2)
    expect(images.size).toBe(1)
  })
})
