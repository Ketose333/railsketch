import type { Coordinate, LineGeometry, RailLine, Scenario, ScenarioRoute } from '../types'
import { isCoordinate, MAX_ALIGNMENT_POINTS } from './alignment'
import { planarDistance, polylineLength, projectToSegments } from './stationAlong'
import type { Baseline } from './baseline'
import { coverageContains } from './coverageScope'

export const PLANNING_FILE_BYTES = 2 * 1024 * 1024
export const MAX_DEMAND_POINTS = 2000
export type ProposalReference = {
  schemaVersion: 1
  lineId: string
  name: string
  planSource: { name: string; url: string; date: string | null; verifiedAt: string }
  alignmentSource: { name: string; url: string; date: string | null; crs: 'EPSG:4326'; quality: 'surveyed' | 'digitized' | 'schematic'; accuracyMetres: number | null; fileSha256: string; usageTerms: string }
  geometry: LineGeometry
}
export type DemandMetric = 'population' | 'employment' | 'observed_trips' | 'relative_index'
export type DemandDataset = {
  schemaVersion: 1
  sourceName: string
  sourceUrl: string
  sourceDate: string | null
  year: number
  metric: DemandMetric
  unit: string
  coverage: 'sample' | 'complete'
  coverageBbox: [number, number, number, number]
  points: { id: string; coordinate: Coordinate; value: number | null }[]
}
export type DemandStudy = { dataset: DemandDataset; catchmentMetres: number; fileSha256: string }
export type StationProposalRun = { createdAt: string; source: { name: string; url: string; date: string | null; year: number; metric: DemandMetric; fileSha256: string }; settings: { catchmentMetres: number; minSpacingMetres: number; maxStations: number }; addedStationIds: string[] }
export const DEMAND_METRICS: Record<DemandMetric, string> = { population: '인구', employment: '종사자', observed_trips: '관측 통행', relative_index: '상대 지표' }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max = 500): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const date = (v: unknown): v is string | null => v === null || typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
const httpUrl = (v: unknown): v is string => { if (!text(v, 2000)) return false; try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password } catch { return false } }
const fail = (message: string): never => { throw Error(message) }

export function parseProposalGeometry(value: unknown): LineGeometry {
  if (!object(value)) return fail('제안 선형은 GeoJSON LineString 또는 Feature여야 합니다.')
  if (value.crs !== undefined) return fail('GeoJSON의 crs 항목을 제거하기 전에 원 자료를 WGS84 경위도로 변환해 주세요.')
  const geometry = value.type === 'Feature' ? value.geometry : value
  if (object(geometry) && geometry.crs !== undefined) return fail('선형 좌표를 EPSG:4326 경위도로 변환해 주세요.')
  if (!object(geometry) || geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2 || geometry.coordinates.length > MAX_ALIGNMENT_POINTS || !geometry.coordinates.every(isCoordinate)) return fail('선형은 WGS84 [경도, 위도] 좌표 2~2000개의 단일 LineString이어야 합니다.')
  const coordinates = geometry.coordinates.map((p: Coordinate): Coordinate => [p[0], p[1]])
  if (polylineLength(coordinates) === 0) return fail('제안 선형의 길이가 0입니다.')
  return { type: 'LineString', coordinates }
}

/** An uploaded geometry carries the uploader's source assertion; no automatic official verification. */
export function parseProposalReference(value: unknown): ProposalReference {
  if (!object(value) || value.schemaVersion !== 1 || !text(value.lineId, 128) || !text(value.name, 100) || !object(value.planSource) || !object(value.alignmentSource)) return fail('제안 노선 근거 형식이 잘못되었습니다.')
  const plan = value.planSource, source = value.alignmentSource
  if (!text(plan.name) || !httpUrl(plan.url) || !date(plan.date) || typeof plan.verifiedAt !== 'string' || !date(plan.verifiedAt)) return fail('계획 자료의 출처와 확인일을 확인해 주세요.')
  if (!text(source.name) || !httpUrl(source.url) || !date(source.date) || source.crs !== 'EPSG:4326' || !['surveyed', 'digitized', 'schematic'].includes(source.quality as string) || !(source.accuracyMetres === null || typeof source.accuracyMetres === 'number' && Number.isFinite(source.accuracyMetres) && source.accuracyMetres > 0 && source.accuracyMetres <= 100_000) || typeof source.fileSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(source.fileSha256) || !text(source.usageTerms, 1000)) return fail('선형 자료의 출처·정밀도·해시·이용 조건을 확인해 주세요.')
  return {
    schemaVersion: 1, lineId: value.lineId, name: value.name,
    planSource: { name: plan.name, url: plan.url, date: plan.date, verifiedAt: plan.verifiedAt },
    alignmentSource: { name: source.name, url: source.url, date: source.date, crs: 'EPSG:4326', quality: source.quality as ProposalReference['alignmentSource']['quality'], accuracyMetres: source.accuracyMetres as number | null, fileSha256: source.fileSha256, usageTerms: source.usageTerms },
    geometry: parseProposalGeometry(value.geometry),
  }
}

export function appendProposal(scenario: Scenario, reference: ProposalReference): Scenario {
  if (scenario.routes.length >= 50) return fail('시나리오 노선은 최대 50개입니다.')
  const proposalReference = parseProposalReference(reference)
  const route: ScenarioRoute = { id: crypto.randomUUID(), name: proposalReference.name, geometry: structuredClone(proposalReference.geometry), stations: [], proposalReference }
  return { ...structuredClone(scenario), updatedAt: new Date().toISOString(), routes: [...structuredClone(scenario.routes), route] }
}

export function referenceForLine(line: RailLine, geometry: LineGeometry, source: ProposalReference['alignmentSource']): ProposalReference {
  if (line.status === 'operating') return fail('제안·계획 노선을 선택해 주세요.')
  return parseProposalReference({ schemaVersion: 1, lineId: line.id, name: line.name, planSource: { name: line.sourceName, url: line.sourceUrl, date: line.sourceDate, verifiedAt: line.verifiedAt }, alignmentSource: source, geometry })
}

export function parseDemandDataset(value: unknown): DemandDataset {
  if (!object(value) || value.schemaVersion !== 1 || !text(value.sourceName) || !httpUrl(value.sourceUrl) || !date(value.sourceDate) || typeof value.year !== 'number' || !Number.isInteger(value.year) || value.year < 1900 || value.year > 2200 || !Object.hasOwn(DEMAND_METRICS, value.metric as string) || !text(value.unit, 40) || !['sample', 'complete'].includes(value.coverage as string) || !Array.isArray(value.coverageBbox) || value.coverageBbox.length !== 4 || !isCoordinate(value.coverageBbox.slice(0, 2)) || !isCoordinate(value.coverageBbox.slice(2)) || value.coverageBbox[0] >= value.coverageBbox[2] || value.coverageBbox[1] >= value.coverageBbox[3] || !Array.isArray(value.points) || !value.points.length || value.points.length > MAX_DEMAND_POINTS) return fail('수요 자료의 출처·연도·단위·범위·점 자료 형식을 확인해 주세요.')
  const box = value.coverageBbox as DemandDataset['coverageBbox'], seen = new Set<string>()
  const points = value.points.map(p => {
    if (!object(p) || !text(p.id, 128) || seen.has(p.id) || !isCoordinate(p.coordinate) || p.coordinate[0] < box[0] || p.coordinate[0] > box[2] || p.coordinate[1] < box[1] || p.coordinate[1] > box[3] || !(p.value === null || typeof p.value === 'number' && Number.isFinite(p.value) && p.value >= 0 && p.value <= 1e12)) return fail('수요 점의 ID·범위·값이 잘못되었습니다. 비공개·미관측 값은 null로 기록하세요.')
    seen.add(p.id)
    return { id: p.id, coordinate: [p.coordinate[0], p.coordinate[1]] as Coordinate, value: p.value as number | null }
  })
  return { schemaVersion: 1, sourceName: value.sourceName, sourceUrl: value.sourceUrl, sourceDate: value.sourceDate, year: value.year, metric: value.metric as DemandMetric, unit: value.unit, coverage: value.coverage as DemandDataset['coverage'], coverageBbox: [...box], points }
}

export function parseDemandStudy(value: unknown): DemandStudy {
  if (!object(value) || typeof value.catchmentMetres !== 'number' || !Number.isFinite(value.catchmentMetres) || value.catchmentMetres < 100 || value.catchmentMetres > 3000 || typeof value.fileSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.fileSha256)) return fail('역세권 가정은 100~3000m이며 자료 파일 해시가 필요합니다.')
  return { dataset: parseDemandDataset(value.dataset), catchmentMetres: value.catchmentMetres, fileSha256: value.fileSha256 }
}

export function parseStationProposalRuns(value: unknown): StationProposalRun[] {
  if (!Array.isArray(value) || value.length > 50) return fail('정차역 후보 이력은 최대 50회입니다.')
  return value.map(run => {
    if (!object(run) || typeof run.createdAt !== 'string' || run.createdAt.length > 40 || Number.isNaN(Date.parse(run.createdAt)) || !object(run.source) || !object(run.settings) || !Array.isArray(run.addedStationIds) || run.addedStationIds.length > 20 || !run.addedStationIds.every(id => text(id, 128)) || new Set(run.addedStationIds).size !== run.addedStationIds.length) return fail('정차역 후보 이력 형식이 잘못되었습니다.')
    const s = run.source, p = run.settings
    if (!text(s.name) || !httpUrl(s.url) || !date(s.date) || typeof s.year !== 'number' || !Number.isInteger(s.year) || s.year < 1900 || s.year > 2200 || !Object.hasOwn(DEMAND_METRICS, s.metric as string) || typeof s.fileSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(s.fileSha256) || typeof p.catchmentMetres !== 'number' || !Number.isFinite(p.catchmentMetres) || p.catchmentMetres < 100 || p.catchmentMetres > 3000 || typeof p.minSpacingMetres !== 'number' || !Number.isFinite(p.minSpacingMetres) || p.minSpacingMetres < 100 || p.minSpacingMetres > 5000 || typeof p.maxStations !== 'number' || !Number.isInteger(p.maxStations) || p.maxStations < 1 || p.maxStations > 20 || run.addedStationIds.length > p.maxStations) return fail('정차역 후보 이력의 원천·가정이 잘못되었습니다.')
    return { createdAt: run.createdAt, source: { name: s.name, url: s.url, date: s.date, year: s.year, metric: s.metric as DemandMetric, fileSha256: s.fileSha256 }, settings: { catchmentMetres: p.catchmentMetres, minSpacingMetres: p.minSpacingMetres, maxStations: p.maxStations }, addedStationIds: [...run.addedStationIds] as string[] }
  })
}

export function compareProposal(route: ScenarioRoute) {
  const source = route.proposalReference
  if (!source) return null
  const reference = source.geometry.coordinates, design = route.geometry.coordinates
  const comparisonLimited = reference.length * design.length * 2 > 2_000_000
  const vertexDistances = design.length >= 2 && !comparisonLimited ? [...reference.map(p => projectToSegments([design], p)!.distance), ...design.map(p => projectToSegments([reference], p)!.distance)] : []
  return { referenceLengthMetres: polylineLength(reference), designLengthMetres: polylineLength(design), changed: JSON.stringify(reference) !== JSON.stringify(design), comparisonLimited, maxVertexDeviationMetres: vertexDistances.length ? Math.max(...vertexDistances) : null }
}

export function catchmentWithinBbox(point: Coordinate, radius: number, bbox: [number, number, number, number]): boolean {
  const longitudeMargin = radius / (111195 * Math.cos(point[1] * Math.PI / 180)), latitudeMargin = radius / 111195
  return Number.isFinite(longitudeMargin) && longitudeMargin > 0 && point[0] - longitudeMargin >= bbox[0] && point[0] + longitudeMargin <= bbox[2] && point[1] - latitudeMargin >= bbox[1] && point[1] + latitudeMargin <= bbox[3]
}

/** Spatial lookup avoids multiplying every source cell by every station on each UI refresh. */
export function catchmentMatcher(stations: Coordinate[], radius: number): (point: Coordinate) => boolean {
  const cellSize = radius / 111195, cells = new Map<string, Coordinate[]>()
  const key = (x: number, y: number) => `${x},${y}`
  for (const station of stations) {
    const cell = key(Math.floor(station[0] / cellSize), Math.floor(station[1] / cellSize))
    const bucket = cells.get(cell) ?? []; bucket.push(station); cells.set(cell, bucket)
  }
  return point => {
    const x = Math.floor(point[0] / cellSize), y = Math.floor(point[1] / cellSize)
    const width = Math.ceil(1 / Math.max(.01, Math.cos(point[1] * Math.PI / 180))) + 1
    for (let dx = -width; dx <= width; dx++) for (let dy = -2; dy <= 2; dy++) {
      if (cells.get(key(x + dx, y + dy))?.some(station => planarDistance(point, station) <= radius)) return true
    }
    return false
  }
}

/** Spatial coverage of supplied observations, not a ridership forecast. Each point is counted once. */
export function compareDemand(routes: ScenarioRoute[], study: DemandStudy, baseline: Baseline) {
  const { dataset, catchmentMetres: radius } = study
  const operating = new Set(baseline.lines.filter(l => l.status === 'operating').map(l => l.id))
  const existing = baseline.stations.filter(s => s.coordinate && s.lineIds.some(id => operating.has(id))).map(s => s.coordinate!)
  // Bound both crowded spatial buckets and the lookup loops near the poles.
  const stationCount = routes.reduce((n, r) => n + r.stations.filter(s => s.along).length, 0)
  const lookupCells = dataset.points.reduce((n, p) => n + (2 * (Math.ceil(1 / Math.max(.01, Math.cos(p.coordinate[1] * Math.PI / 180))) + 1) + 1) * 5, 0)
  const work = dataset.points.length * (existing.length + stationCount) + lookupCells * (routes.length + 1)
  if (work > 2_000_000) return routes.map(route => ({ routeId: route.id, routeName: route.name, stationCount: route.stations.filter(s => s.along).length, coveredPoints: 0, coveredValue: 0, newlyCoveredValue: null, unknownPoints: 0, complete: false, calculationLimited: true }))
  const servedExisting = catchmentMatcher(existing, radius)
  const baselineCoverage = dataset.points.map(p => servedExisting(p.coordinate))
  return routes.map(route => {
    const stations = route.stations.filter(s => s.along).map(s => s.coordinate)
    const served = catchmentMatcher(stations, radius)
    let baselineComparable = !!baseline.coverage && !baseline.error
    let coveredValue = 0, newlyCoveredValue = 0, unknownPoints = 0, coveredPoints = 0
    dataset.points.forEach((point, i) => {
      if (!served(point.coordinate)) return
      coveredPoints++
      if (!baseline.coverage || !coverageContains(point.coordinate, baseline.coverage, radius)) baselineComparable = false
      if (point.value === null) { unknownPoints++; return }
      coveredValue += point.value
      if (!baselineCoverage[i]) newlyCoveredValue += point.value
    })
    const box = dataset.coverageBbox
    const fullyInside = stations.length > 0 && stations.every(s => catchmentWithinBbox(s, radius, box))
    return { routeId: route.id, routeName: route.name, stationCount: stations.length, coveredPoints, coveredValue, newlyCoveredValue: baselineComparable ? newlyCoveredValue : null, unknownPoints, complete: dataset.coverage === 'complete' && fullyInside && unknownPoints === 0, calculationLimited: false }
  })
}

export async function readPlanningFile(file: File): Promise<{ value: unknown; sha256: string }> {
  if (file.size > PLANNING_FILE_BYTES) return fail('자료 파일은 2MiB 이하로 나눠 주세요.')
  const bytes = await file.arrayBuffer()
  if (bytes.byteLength > PLANNING_FILE_BYTES) return fail('자료 파일 크기 상한을 넘었습니다.')
  const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('')
  try { return { value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)), sha256 } } catch { return fail('UTF-8 JSON 파일을 확인해 주세요.') }
}
