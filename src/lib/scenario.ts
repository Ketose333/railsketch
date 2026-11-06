import { parseRouteCostStudy } from './proposalCosts'
import { parseOperationsStudy } from './operationsAnalysis'
import { parseGeneratedReference } from './legacyRouteReference'
import { parseDemandStudy, parseProposalReference, parseStationProposalRuns } from './proposalPlanning'
import { isCoordinate, MAX_ALIGNMENT_POINTS, parseAlignment, routeAlignment, sampleAlignment, sampleAlignmentSegments } from './alignment'
import { ALONG_TOLERANCE_METRES, alongCoordinate, isAlongInRange, planarDistance } from './stationAlong'
import { VIRTUAL_LINE_COLOR } from '../config'
import { validateInterchanges } from './interchanges'
import type { Coordinate, LineGeometry, RouteAlignment, RouteBranch, Scenario, ScenarioRoute, ScenarioStation, StationAlong } from '../types'

const MAX_POINTS = MAX_ALIGNMENT_POINTS
const MAX_STATIONS = 500
export const MAX_SCENARIO_ROUTES = 50
/** 노선당 분기 상한(#99). 노선 전체 선형 점·역 상한은 본선과 분기의 합계다. */
export const MAX_ROUTE_BRANCHES = 8
export const SCENARIO_SCHEMA_VERSION = 2
const NEW_ROUTE_COLORS = [VIRTUAL_LINE_COLOR, '#D9485F', '#168A68', '#7657B5', '#C27A00', '#087EA4'] as const

export { isCoordinate } from './alignment'

/** 가상 노선 색상은 `#RRGGBB` 6자리 hex 만 허용한다(대소문자 무관, 단축형·알파·이름색 불가). */
export const ROUTE_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
export const isRouteColor = (value: unknown): value is string => typeof value === 'string' && ROUTE_COLOR_PATTERN.test(value)
/** 색상을 고르지 않은 legacy 노선은 기본 파란색으로 표시한다(파일에는 필드를 덧붙이지 않는다). */
export const routeColor = (route: Pick<ScenarioRoute, 'color'> | undefined): string => route?.color ?? VIRTUAL_LINE_COLOR

const MAX_ID = 128
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MAX_ID

/** along 은 {segment 정수, t 0~1 유한수} 두 필드만 허용한다(#68). */
function parseAlong(value: unknown): StationAlong {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('역의 선 위 위치 정보가 잘못되었습니다.')
  const data = value as Record<string, unknown>
  if (Object.keys(data).some(key => key !== 'segment' && key !== 't') || typeof data.segment !== 'number' || !Number.isInteger(data.segment) || data.segment < 0 || typeof data.t !== 'number' || !Number.isFinite(data.t) || data.t < 0 || data.t > 1) throw Error('역의 선 위 위치 정보가 잘못되었습니다.')
  return { segment: data.segment, t: data.t }
}
/** along 이 있는 역은 노선에 그 구간이 있어야 하고, along 으로 계산한 좌표가 저장 좌표와 약 1m 안이어야 한다(무음 보정 없음). */
function checkStationsAlong(stations: ScenarioStation[], segments: Coordinate[][]) {
  for (const station of stations) {
    if (!station.along) continue
    if (!isAlongInRange(station.along, segments.length)) throw Error('역의 선 위 위치가 노선 구간 범위를 벗어났습니다.')
    if (planarDistance(alongCoordinate(segments, station.along), station.coordinate) > ALONG_TOLERANCE_METRES) throw Error('역의 선 위 위치와 역 좌표가 일치하지 않습니다.')
  }
}

type RawRecord = Record<string, unknown>
const isGeometry = (value: unknown): value is LineGeometry => !!value && typeof value === 'object' && (value as RawRecord).type === 'LineString' && Array.isArray((value as RawRecord).coordinates) && ((value as RawRecord).coordinates as unknown[]).length <= MAX_POINTS && ((value as RawRecord).coordinates as unknown[]).every(isCoordinate)

/** 정차역 목록. 역 ID 는 노선 전체(본선+분기)에서 고유해야 하므로 stationIds 를 공유한다. */
function parseStations(raw: unknown[], stationIds: Set<string>): ScenarioStation[] {
  return raw.map((value): ScenarioStation => {
    const station = value as RawRecord
    if (!station || typeof station !== 'object' || !id(station.id) || typeof station.name !== 'string' || station.name.length > 100 || !isCoordinate(station.coordinate) || (station.connectsToStationId !== undefined && !id(station.connectsToStationId)) || (station.interchangeId !== undefined && !id(station.interchangeId))) throw Error('역 정보가 잘못되었습니다.')
    if (stationIds.has(station.id)) throw Error('중복된 역 ID가 있습니다.')
    stationIds.add(station.id)
    const along = station.along === undefined ? undefined : parseAlong(station.along)
    const coordinate = station.coordinate as Coordinate
    return { id: station.id, name: station.name, coordinate: [coordinate[0], coordinate[1]], ...(station.connectsToStationId !== undefined && { connectsToStationId: station.connectsToStationId as string }), ...(station.interchangeId !== undefined && { interchangeId: station.interchangeId as string }), ...(along && { along }) }
  })
}

/** 한 구간(본선 또는 분기)의 선형·곡선·선 위 역 일치를 검사한다. */
function parseSection(geometry: LineGeometry, rawAlignment: unknown, stations: ScenarioStation[]): { geometry: LineGeometry; alignment?: RouteAlignment } {
  const alignment = rawAlignment === undefined ? undefined : parseAlignment(rawAlignment)
  if (alignment) {
    const expected = sampleAlignment(alignment)
    if (expected.length !== geometry.coordinates.length || expected.some((point, index) => point[0] !== geometry.coordinates[index][0] || point[1] !== geometry.coordinates[index][1])) throw Error('곡선 편집 정보와 표시 선형이 일치하지 않습니다.')
  }
  const copied: LineGeometry = { type: 'LineString', coordinates: geometry.coordinates.map((point): Coordinate => [point[0], point[1]]) }
  if (stations.some(station => station.along)) checkStationsAlong(stations, sampleAlignmentSegments(alignment ?? routeAlignment({ geometry: copied } as ScenarioRoute)))
  return { geometry: copied, ...(alignment && { alignment }) }
}

/**
 * 노선 분기(#99). 분기는 본선 또는 배열에서 앞선 분기의 선 위 정차역에서만 갈라지는 트리이며, 선형 첫 점은 분기역 위치다.
 * 분기 역의 가상 환승(interchangeId)은 환승 검증이 분기를 지원하는 다음 단계 전까지 받지 않는다.
 */
function parseBranches(raw: unknown, trunk: ScenarioStation[], stationIds: Set<string>): RouteBranch[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw) || raw.length > MAX_ROUTE_BRANCHES) throw Error(`노선 분기는 ${MAX_ROUTE_BRANCHES}개까지 둘 수 있습니다.`)
  const branchIds = new Set<string>()
  const onLine = new Map(trunk.filter(station => station.along).map(station => [station.id, station]))
  return raw.map((value): RouteBranch => {
    const branch = value as RawRecord
    if (!branch || typeof branch !== 'object' || !id(branch.id) || (branch.name !== undefined && (typeof branch.name !== 'string' || branch.name.length > 100)) || !id(branch.fromStationId) || !isGeometry(branch.geometry) || branch.geometry.coordinates.length < 2 || !Array.isArray(branch.stations) || branch.stations.length > MAX_STATIONS) throw Error('노선 분기 형식이 잘못되었습니다.')
    if (branchIds.has(branch.id)) throw Error('중복된 분기 ID가 있습니다.')
    branchIds.add(branch.id)
    const junction = onLine.get(branch.fromStationId)
    if (!junction) throw Error('분기는 본선이나 앞선 분기의 선 위 역에서 시작해야 합니다.')
    if (planarDistance(branch.geometry.coordinates[0], junction.coordinate) > ALONG_TOLERANCE_METRES) throw Error('분기 선형의 첫 점이 분기역 위치와 일치하지 않습니다.')
    const stations = parseStations(branch.stations, stationIds)
    if (stations.some(station => station.interchangeId)) throw Error('분기 구간의 역은 아직 다른 가상 노선과 환승 연결할 수 없습니다.')
    const section = parseSection(branch.geometry, branch.alignment, stations)
    for (const station of stations) if (station.along) onLine.set(station.id, station)
    return { id: branch.id, ...(branch.name !== undefined && { name: branch.name as string }), fromStationId: branch.fromStationId, geometry: section.geometry, stations, ...(section.alignment && { alignment: section.alignment }) }
  })
}

export const BRANCH_JUNCTION_EDIT_MESSAGE = '분기가 시작되는 역은 아직 옮기거나 지울 수 없습니다. 분기 편집은 다음 업데이트에서 지원합니다.'
/**
 * 편집 결과가 노선 분기(#99)를 끊는지 가볍게 확인한다. 1단계 편집기는 본선만 바꾸므로, 분기역이 사라지거나 선 밖이 되거나
 * 분기 선형 첫 점과 어긋나면 그 편집을 거부해 저장·재로드가 실패하는 상태를 만들지 않는다. 문제가 없으면 null.
 */
export function branchJunctionError(scenario: Pick<Scenario, 'routes'>): string | null {
  for (const route of scenario.routes) {
    if (!route.branches?.length) continue
    const onLine = new Map(route.stations.filter(station => station.along).map(station => [station.id, station]))
    for (const branch of route.branches) {
      const junction = onLine.get(branch.fromStationId)
      if (!junction || !branch.geometry.coordinates[0] || planarDistance(branch.geometry.coordinates[0], junction.coordinate) > ALONG_TOLERANCE_METRES) return BRANCH_JUNCTION_EDIT_MESSAGE
      for (const station of branch.stations) if (station.along) onLine.set(station.id, station)
    }
  }
  return null
}
/** 노선 분기가 하나라도 있으면 true. 아직 분기를 반영하지 않는 화면(분석·이미지)의 안내에 쓴다. */
export const scenarioHasBranches = (scenario: Pick<Scenario, 'routes'>) => scenario.routes.some(route => (route.branches?.length ?? 0) > 0)

export function parseScenario(value: unknown): Scenario {
  if (!value || typeof value !== 'object') throw Error('올바른 시나리오 파일이 아닙니다.')
  const data = value as Record<string, unknown>
  if ((data.schemaVersion !== 1 && data.schemaVersion !== SCENARIO_SCHEMA_VERSION) || !id(data.id) || typeof data.name !== 'string' || typeof data.updatedAt !== 'string' || typeof data.dataVersion !== 'string' || !Array.isArray(data.routes) || data.routes.length < 1 || data.routes.length > MAX_SCENARIO_ROUTES) throw Error('시나리오에는 노선이 1개 이상 50개 이하 있어야 합니다.')
  if (data.name.length > 100 || data.dataVersion.length > 100) throw Error('시나리오 정보가 너무 깁니다.')
  if (Number.isNaN(Date.parse(data.updatedAt))) throw Error('시나리오 수정 시각이 올바르지 않습니다.')
  if (data.schemaVersion === 1 && data.routes.some(route => !!route && typeof route === 'object' && (route as RawRecord).branches !== undefined)) throw Error('노선 분기는 시나리오 형식 2에서만 쓸 수 있습니다.')
  const sectionPoints = (section: unknown) => ((section as RawRecord | null)?.geometry as RawRecord | undefined)?.coordinates instanceof Array ? (((section as RawRecord).geometry as RawRecord).coordinates as unknown[]).length : 0
  const totalPoints = (data.routes as unknown[]).reduce((n: number, route) => n + sectionPoints(route) + (Array.isArray((route as RawRecord | null)?.branches) ? ((route as RawRecord).branches as unknown[]).reduce((m: number, branch) => m + sectionPoints(branch), 0) : 0), 0)
  if (JSON.stringify(data).length > 4 * 1024 * 1024 || totalPoints > 20_000) throw Error('시나리오 크기 상한을 넘었습니다.')
  const routeIds = new Set<string>()
  const routes = (data.routes as RawRecord[]).map((route): ScenarioRoute => {
    if (!route || typeof route !== 'object' || !id(route.id) || typeof route.name !== 'string' || route.name.length > 100 || !isGeometry(route.geometry) || !Array.isArray(route.stations) || route.stations.length > MAX_STATIONS) throw Error('노선 또는 좌표 형식이 잘못되었습니다.')
    if (routeIds.has(route.id)) throw Error('중복된 노선 ID가 있습니다.')
    routeIds.add(route.id)
    const stationIds = new Set<string>()
    const stations = parseStations(route.stations, stationIds)
    if (route.color !== undefined && !isRouteColor(route.color)) throw Error('노선 색상은 #RRGGBB 형식이어야 합니다.')
    const section = parseSection(route.geometry, route.alignment, stations)
    const branches = parseBranches(route.branches, stations, stationIds)
    if (branches) {
      const points = section.geometry.coordinates.length + branches.reduce((n, branch) => n + branch.geometry.coordinates.length, 0)
      if (points > MAX_POINTS || stationIds.size > MAX_STATIONS) throw Error(`분기를 합친 노선 하나의 선형 점은 ${MAX_POINTS}개, 역은 ${MAX_STATIONS}개까지입니다.`)
    }
    return { id: route.id, name: route.name, geometry: section.geometry, stations, ...(section.alignment && { alignment: section.alignment }), ...(branches && branches.length > 0 && { branches }), ...(route.color !== undefined && { color: route.color as string }), ...(route.generatedFrom !== undefined && { generatedFrom: parseGeneratedReference(route.generatedFrom) }), ...(route.proposalReference !== undefined && { proposalReference: parseProposalReference(route.proposalReference) }), ...(route.stationProposalRuns !== undefined && { stationProposalRuns: parseStationProposalRuns(route.stationProposalRuns) }), ...(route.costStudy !== undefined && { costStudy: parseRouteCostStudy(route.costStudy) }) }
  })
  // 형식 1 파일은 분기 없는 형식 2로 그대로 읽는다(#99). 저장은 형식 2로만 한다.
  const scenario: Scenario = { schemaVersion: SCENARIO_SCHEMA_VERSION, id: data.id, name: data.name, updatedAt: data.updatedAt, dataVersion: data.dataVersion, routes, ...(data.demandStudy !== undefined && { demandStudy: parseDemandStudy(data.demandStudy) }), ...(data.operationalStudy !== undefined && { operationalStudy: parseOperationsStudy(data.operationalStudy) }) }
  validateInterchanges(scenario)
  return scenario
}

export function blankScenario(dataVersion: string): Scenario {
  return { schemaVersion: SCENARIO_SCHEMA_VERSION, id: crypto.randomUUID(), name: '새 시나리오', updatedAt: new Date().toISOString(), dataVersion, routes: [{ id: crypto.randomUUID(), name: '가상 1호선', geometry: { type: 'LineString', coordinates: [] }, stations: [] }] }
}

/** Create a distinct, empty route that is ready for drawing in the editor. */
export function createEmptyRoute(routes: ScenarioRoute[]): ScenarioRoute {
  let number = 1
  while (routes.some(route => route.name === `가상 ${number}호선`)) number++
  const usedColors = new Set(routes.map(route => routeColor(route).toUpperCase()))
  const generatedColors = Array.from({ length: MAX_SCENARIO_ROUTES }, (_, index) => {
    const hue = (211 + index * 137.508) % 360
    const saturation = 0.68, lightness = 0.36
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation
    const x = chroma * (1 - Math.abs((hue / 60) % 2 - 1))
    const [r, g, b] = hue < 60 ? [chroma, x, 0] : hue < 120 ? [x, chroma, 0] : hue < 180 ? [0, chroma, x] : hue < 240 ? [0, x, chroma] : hue < 300 ? [x, 0, chroma] : [chroma, 0, x]
    const m = lightness - chroma / 2
    return `#${[r, g, b].map(channel => Math.round((channel + m) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
  })
  const color = [...NEW_ROUTE_COLORS, ...generatedColors].find(candidate => !usedColors.has(candidate.toUpperCase()))!
  return { id: crypto.randomUUID(), name: `가상 ${number}호선`, color, geometry: { type: 'LineString', coordinates: [] }, stations: [] }
}

export function cloneScenario(scenario: Scenario): Scenario { return structuredClone(scenario) }
