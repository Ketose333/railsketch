import type { Coordinate, Coverage } from '../types'

export type CoverageExtent = Coverage | [number, number, number, number]

export function radialDistance(a: Coordinate, b: Coordinate, earthRadius = 6371008.8): number {
  const rad = Math.PI / 180, lat1 = a[1] * rad, lat2 = b[1] * rad
  const h = Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((b[0] - a[0]) * rad / 2) ** 2
  return 2 * earthRadius * Math.asin(Math.min(1, Math.sqrt(h)))
}

function ringContains(point: Coordinate, ring: Coordinate[]): boolean {
  let result = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]) result = !result
  }
  return result
}

function boundaryDistance(point: Coordinate, rings: Coordinate[][]): number {
  const xScale = 111195 * Math.cos(point[1] * Math.PI / 180), yScale = 111195
  let result = Infinity
  for (const ring of rings) for (let i = 1; i < ring.length; i++) {
    const a = [(ring[i - 1][0] - point[0]) * xScale, (ring[i - 1][1] - point[1]) * yScale]
    const b = [(ring[i][0] - point[0]) * xScale, (ring[i][1] - point[1]) * yScale]
    const dx = b[0] - a[0], dy = b[1] - a[1], length = dx * dx + dy * dy
    const t = length ? Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / length)) : 0
    result = Math.min(result, Math.hypot(a[0] + t * dx, a[1] + t * dy))
  }
  return result
}

/** Bounding box is an envelope; radial scope and source boundary decide actual eligibility. */
export function coverageContains(point: Coordinate, coverage: CoverageExtent, catchmentMetres = 0): boolean {
  const bbox = Array.isArray(coverage) ? coverage : coverage.bbox
  const latMargin = catchmentMetres / 111195, lonMargin = latMargin / Math.cos(point[1] * Math.PI / 180)
  if (point[0] - lonMargin < bbox[0] || point[0] + lonMargin > bbox[2] || point[1] - latMargin < bbox[1] || point[1] + latMargin > bbox[3]) return false
  if (Array.isArray(coverage)) return true
  if (coverage.regionId === 'south-korea' && !coverage.sourceBoundary) return false
  const radial = coverage.radialScope
  if (radial && radialDistance(point, radial.center, radial.earthRadiusMetres) + catchmentMetres > radial.radiusMetres) return false
  const polygons = coverage.sourceBoundary?.geometry.coordinates
  if (polygons && !polygons.some(rings => ringContains(point, rings[0]) && !rings.slice(1).some(ring => ringContains(point, ring)) && (catchmentMetres === 0 || boundaryDistance(point, rings) >= catchmentMetres * 1.01))) return false
  return true
}

function touchesSegment(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate): boolean {
  const cross = (p: Coordinate, q: Coordinate, r: Coordinate) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const sign = (value: number) => Math.abs(value) <= 1e-12 ? 0 : Math.sign(value)
  const on = (p: Coordinate, q: Coordinate, r: Coordinate) => r[0] >= Math.min(p[0], q[0]) - 1e-12 && r[0] <= Math.max(p[0], q[0]) + 1e-12 && r[1] >= Math.min(p[1], q[1]) - 1e-12 && r[1] <= Math.max(p[1], q[1]) + 1e-12
  const abC = sign(cross(a, b, c)), abD = sign(cross(a, b, d)), cdA = sign(cross(c, d, a)), cdB = sign(cross(c, d, b))
  return abC * abD < 0 && cdA * cdB < 0 || abC === 0 && on(a, b, c) || abD === 0 && on(a, b, d) || cdA === 0 && on(c, d, a) || cdB === 0 && on(c, d, b)
}

/** Reject an entire segment conservatively when it touches an extraction edge or crosses a hole. */
export function coverageContainsSegment(a: Coordinate, b: Coordinate, coverage: CoverageExtent): boolean {
  if (!coverageContains(a, coverage) || !coverageContains(b, coverage)) return false
  if (Array.isArray(coverage)) return true
  for (const rings of coverage.sourceBoundary?.geometry.coordinates ?? []) for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) if (touchesSegment(a, b, ring[i - 1], ring[i])) return false
  }
  return coverageContains([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], coverage)
}
