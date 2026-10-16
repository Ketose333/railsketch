/** One locally generated image per map style; no font glyph, canvas or remote resource is needed. */
export const ANCHOR_MARKER_ID = 'railsketch-edit-anchor'
export const ANCHOR_MARKER_PIXEL_RATIO = 2
const IMAGE_SIZE = 36
const PADDING = 2
const BORDER = 6
type MarkerImage = { width: number; height: number; data: Uint8Array }
type MarkerMap = {
  hasImage: (id: string) => boolean
  addImage: (id: string, image: MarkerImage, options: { pixelRatio: number }) => unknown
  updateImage: (id: string, image: MarkerImage) => unknown
}
const colors = new WeakMap<MarkerMap, string>()

/** A 16px square with a 3px route-colored border and a white center at 2x resolution. */
export function anchorMarkerImage(color: string): MarkerImage {
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw Error('앵커 색상은 #RRGGBB 형식이어야 합니다.')
  const rgb = [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16))
  const data = new Uint8Array(IMAGE_SIZE * IMAGE_SIZE * 4)
  for (let y = PADDING; y < IMAGE_SIZE - PADDING; y++) for (let x = PADDING; x < IMAGE_SIZE - PADDING; x++) {
    const inner = x >= PADDING + BORDER && y >= PADDING + BORDER && x < IMAGE_SIZE - PADDING - BORDER && y < IMAGE_SIZE - PADDING - BORDER
    const index = (y * IMAGE_SIZE + x) * 4
    data[index] = inner ? 255 : rgb[0]
    data[index + 1] = inner ? 255 : rgb[1]
    data[index + 2] = inner ? 255 : rgb[2]
    data[index + 3] = 255
  }
  return { width: IMAGE_SIZE, height: IMAGE_SIZE, data }
}

/** Reuse the same image ID on recolor; a style reload recreates it even if its color is unchanged. */
export function refreshAnchorMarker(map: MarkerMap, color: string): void {
  const normalized = color.toUpperCase()
  if (!map.hasImage(ANCHOR_MARKER_ID)) {
    map.addImage(ANCHOR_MARKER_ID, anchorMarkerImage(normalized), { pixelRatio: ANCHOR_MARKER_PIXEL_RATIO })
  } else if (colors.get(map) !== normalized) {
    map.updateImage(ANCHOR_MARKER_ID, anchorMarkerImage(normalized))
  } else return
  colors.set(map, normalized)
}
