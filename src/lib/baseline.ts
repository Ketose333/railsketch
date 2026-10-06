import type { BaselineStation, Coverage, RailLine, TrackSegment } from '../types'

export type Baseline = { coverage: Coverage | null; lines: RailLine[]; stations: BaselineStation[]; tracks: TrackSegment[]; error: string | null }

type ObjectValue = Record<string, unknown>
const record = (value: unknown): value is ObjectValue => value !== null && typeof value === 'object' && !Array.isArray(value)
const string = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(string)
const coordinate = (value: unknown): boolean => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && value[0] >= -180 && value[0] <= 180 && value[1] >= -90 && value[1] <= 90
const line = (value: unknown): boolean => record(value) && value.type === 'LineString' && Array.isArray(value.coordinates) && value.coordinates.length >= 2 && value.coordinates.every(coordinate)
const ring = (value: unknown): boolean => Array.isArray(value) && value.length >= 4 && value.every(coordinate)
const polygon = (value: unknown): boolean => Array.isArray(value) && value.length > 0 && value.every(ring)
export const isObstacleGeometry = (value: unknown): boolean => record(value) && (line(value) || value.type === 'Polygon' && polygon(value.coordinates) || value.type === 'MultiPolygon' && Array.isArray(value.coordinates) && value.coordinates.length > 0 && value.coordinates.every(polygon))
const sources = (value: ObjectValue): boolean => string(value.sourceName) && string(value.sourceUrl) && /^https?:\/\//i.test(value.sourceUrl) && (typeof value.sourceDate === 'string' || value.sourceDate === null)
const enumValue = (value: unknown, choices: readonly string[]): boolean => choices.includes(value as string)
const entries = (value: unknown, valid: (entry: unknown) => boolean): boolean => Array.isArray(value) && value.every(valid)

function railLine(value: unknown): boolean {
  return record(value) && string(value.id) && string(value.name) && sources(value) && string(value.verifiedAt) && typeof value.note === 'string' && enumValue(value.mode, ['urban', 'regional', 'conventional', 'high_speed']) && enumValue(value.status, ['operating', 'construction', 'approved', 'basic_plan', 'network_plan', 'concept']) && enumValue(value.geometryQuality, ['surveyed', 'digitized', 'schematic', 'unknown']) && (value.geometry === null || line(value.geometry)) && (value.trackSegmentIds === undefined || strings(value.trackSegmentIds)) && ['regionId', 'regionName', 'number', 'serviceId'].every(key => value[key] === undefined || string(value[key])) && (value.kind === undefined || enumValue(value.kind, ['service', 'facility', 'infrastructure']))
}
function station(value: unknown): boolean {
  return record(value) && string(value.id) && string(value.name) && sources(value) && strings(value.lineIds) && (value.coordinate === null || coordinate(value.coordinate)) &&
    (value.nameSourceName === undefined && value.nameSourceUrl === undefined || string(value.nameSourceName) && string(value.nameSourceUrl) && /^https?:\/\//i.test(value.nameSourceUrl)) &&
    (value.nameSourceDate === undefined || string(value.nameSourceDate) && string(value.nameSourceName) && /^\d{4}-\d{2}-\d{2}$/.test(value.nameSourceDate))
}
function track(value: unknown): boolean {
  return record(value) && string(value.id) && sources(value) && line(value.geometry) && string(value.railway) && (string(value.osmWayId) || typeof value.osmWayId === 'number' && Number.isFinite(value.osmWayId))
}

export async function readJson(path: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}`)
  if (!response.ok) throw Error(`${path}: HTTP ${response.status}`)
  if (!response.headers.get('content-type')?.includes('json')) throw Error(`${path}: JSON 자료를 찾을 수 없습니다.`)
  return response.json()
}

export async function loadBaseline(): Promise<Baseline> {
  const files = ['coverage.json', 'rail-lines.json', 'stations.json', 'track-segments.json']
  const results = await Promise.allSettled(files.map(readJson))
  const errors: string[] = []
  const value = (index: number, valid: (input: unknown) => boolean): unknown | null => {
    const result = results[index]
    if (result.status === 'rejected') {
      errors.push(result.reason instanceof Error ? `${files[index]}: ${result.reason.message}` : `${files[index]}을 읽지 못했습니다.`)
      return null
    }
    if (!valid(result.value)) { errors.push(`${files[index]} 형식이 올바르지 않습니다.`); return null }
    return result.value
  }
  const coverage = value(0, input => {
    if (!input || typeof input !== 'object') return false
    const data = input as Coverage
    const box = data.bbox
    if (data.regionId === 'south-korea' && !data.sourceBoundary) return false
    if (data.radialScope !== undefined) {
      const radial = data.radialScope
      if (!record(radial) || !coordinate(radial.center) || !Number.isFinite(radial.radiusMetres) || radial.radiusMetres <= 0 || radial.radiusMetres > 1000000 || !Number.isFinite(radial.earthRadiusMetres) || radial.earthRadiusMetres < 6300000 || radial.earthRadiusMetres > 6400000 || !string(radial.centerName) || !/^https:\/\//.test(radial.centerSourceUrl) || !string(radial.centerSourceDate)) return false
    }
    if (data.sourceBoundary !== undefined) {
      const boundary = data.sourceBoundary
      if (!record(boundary) || !string(boundary.sourceUrl) || !/^https:\/\//.test(boundary.sourceUrl) || !string(boundary.retrievedAt) || !/^[a-f0-9]{64}$/.test(boundary.sourceSha256) || !record(boundary.geometry) || boundary.geometry.type !== 'MultiPolygon' || !Array.isArray(boundary.geometry.coordinates) || boundary.geometry.coordinates.length === 0 || !boundary.geometry.coordinates.every(polygon)) return false
      let count = 0
      for (const rings of boundary.geometry.coordinates) for (const ring of rings) {
        count += ring.length
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1] || new Set(ring.map(point => `${point[0]},${point[1]}`)).size < 3) return false
      }
      if (count > 10000) return false
    }
    if (data.referenceBbox !== undefined) { const ref = data.referenceBbox; if (!Array.isArray(ref) || ref.length !== 4 || !ref.every(Number.isFinite) || ref[0] >= ref[2] || ref[1] >= ref[3] || ref[0] < -180 || ref[2] > 180 || ref[1] < -90 || ref[3] > 90) return false }
    return data.schemaVersion === 1 && string(data.regionId) && string(data.label) && string(data.asOf) && enumValue(data.completeness, ['draft', 'reviewed']) && Array.isArray(data.reviewedSources) && Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[0] < box[2] && box[1] < box[3] && box[0] >= -180 && box[2] <= 180 && box[1] >= -90 && box[3] <= 90
  }) as Coverage | null
  const lines = value(1, input => entries(input, railLine)) as RailLine[] | null
  const stations = value(2, input => entries(input, station)) as BaselineStation[] | null
  const tracks = value(3, input => entries(input, track)) as TrackSegment[] | null
  return { coverage, lines: lines ?? [], stations: stations ?? [], tracks: tracks ?? [], error: errors.length ? errors.join('; ') : null }
}
