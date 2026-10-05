import { parseRouteCostStudy } from './proposalCosts'
import { parseGeneratedReference } from './legacyRouteReference'
import { parseDemandStudy, parseProposalReference, parseStationProposalRuns } from './proposalPlanning'
import { isCoordinate, MAX_ALIGNMENT_POINTS, parseAlignment, routeAlignment, sampleAlignment, sampleAlignmentSegments } from './alignment'
import { ALONG_TOLERANCE_METRES, alongCoordinate, isAlongInRange, planarDistance } from './stationAlong'
import { VIRTUAL_LINE_COLOR } from '../config'

const MAX_POINTS = MAX_ALIGNMENT_POINTS
const MAX_STATIONS = 500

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
}

export function blankScenario(dataVersion: string): Scenario {
}

export function cloneScenario(scenario: Scenario): Scenario { return structuredClone(scenario) }
