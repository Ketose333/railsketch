import { parseRouteCostStudy } from './proposalCosts'
import { parseOperationsStudy } from './operationsAnalysis'
import { parseGeneratedReference } from './legacyRouteReference'
import { parseDemandStudy, parseProposalReference, parseStationProposalRuns } from './proposalPlanning'
import { isCoordinate, MAX_ALIGNMENT_POINTS, parseAlignment, routeAlignment, sampleAlignment, sampleAlignmentSegments } from './alignment'
import { ALONG_TOLERANCE_METRES, alongCoordinate, isAlongInRange, planarDistance } from './stationAlong'
import { VIRTUAL_LINE_COLOR } from '../config'
import { validateInterchanges } from './interchanges'

const MAX_POINTS = MAX_ALIGNMENT_POINTS
const MAX_STATIONS = 500
export const MAX_SCENARIO_ROUTES = 50
const NEW_ROUTE_COLORS = [VIRTUAL_LINE_COLOR, '#D9485F', '#168A68', '#7657B5', '#C27A00', '#087EA4'] as const

export { isCoordinate } from './alignment'

/** 가상 노선 색상은 `#RRGGBB` 6자리 hex 만 허용한다(대소문자 무관, 단축형·알파·이름색 불가). */
export const ROUTE_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
export const isRouteColor = (value: unknown): value is string => typeof value === 'string' && ROUTE_COLOR_PATTERN.test(value)
/** 색상을 고르지 않은 legacy 노선은 기본 파란색으로 표시한다(파일에는 필드를 덧붙이지 않는다). */
export const routeColor = (route: Pick<ScenarioRoute, 'color'> | undefined): string => route?.color ?? VIRTUAL_LINE_COLOR

const MAX_ID = 128
const id = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= MAX_ID

/** along 은 {segment 정수, t 0~1 유한수} 두 필드만 허용한다. */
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

export function parseScenario(value: unknown): Scenario {
  if (!value || typeof value !== 'object') throw Error('올바른 시나리오 파일이 아닙니다.')
  const data = value as Record<string, unknown>
  if (data.name.length > 100 || data.dataVersion.length > 100) throw Error('시나리오 정보가 너무 깁니다.')
  if (Number.isNaN(Date.parse(data.updatedAt))) throw Error('시나리오 수정 시각이 올바르지 않습니다.')
  const routeIds = new Set<string>()
    if (routeIds.has(route.id)) throw Error('중복된 노선 ID가 있습니다.')
    routeIds.add(route.id)
    const stationIds = new Set<string>()
    if (route.color !== undefined && !isRouteColor(route.color)) throw Error('노선 색상은 #RRGGBB 형식이어야 합니다.')
    }
  })
  validateInterchanges(scenario)
  return scenario
}

export function blankScenario(dataVersion: string): Scenario {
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
