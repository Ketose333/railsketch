import { reconcileInterchanges } from './interchanges'
import { convertSectionRoadPaths, routeMinCurveRadius, stationMoves } from './roadCurve'
import { settleBranches } from './routeSections'
import { parseScenario } from './scenario'
import type { Scenario, ScenarioRoute } from '../types'

const sameCoordinate = (a: readonly number[] | undefined, b: readonly number[] | undefined) => !!a && !!b && a[0] === b[0] && a[1] === b[1]
const allStations = (route: ScenarioRoute) => [...route.stations, ...(route.branches ?? []).flatMap(branch => branch.stations)]

/**
 * 파일을 열 때 기존 도로 참고 꺾은선(alignment.paths)을 도로에 맞춘 곡선으로 바꾼다(#114 3.3, 사용자 결정: 열 때 자동 변환).
 * 노선마다 본선과 분기를 바꾸고, 움직인 가상 환승역은 상대 노선도 함께 옮긴다(reconcileInterchanges).
 * 다음 경우 그 노선은 원래 꺾은선대로 두고 failed 로 센다.
 * - 변환으로 분기역이 움직이는 경우(분기 첫 곡선의 접선·반경이 말없이 깨지지 않게)
 * - 환승·분기·저장 검증 규칙을 깨는 경우
 */
export function convertScenarioRoadPaths(scenario: Scenario): { scenario: Scenario; converted: number; failed: number; movedStations: number; maxMoveMetres: number; unmatched: number } {
  let current = scenario, converted = 0, failed = 0, movedStations = 0, maxMoveMetres = 0, unmatched = 0
  for (const { id } of scenario.routes) {
    const original = current.routes.find(route => route.id === id)!
    const minRadius = routeMinCurveRadius(original)
    const trunk = convertSectionRoadPaths(original, minRadius)
    let routeConverted = trunk.converted, routeFailed = trunk.failed, routeUnmatched = trunk.unmatched
    const branches = original.branches?.map(branch => {
      const result = convertSectionRoadPaths(branch, minRadius)
      routeConverted += result.converted; routeFailed += result.failed; routeUnmatched += result.unmatched
      return result.section
    })
    if (!routeConverted) { failed += routeFailed; continue }
    const route: ScenarioRoute = { ...trunk.section, ...(branches && { branches }) }
    try {
      const before = allStations(original), after = allStations(route)
      for (const branch of original.branches ?? []) {
        if (!sameCoordinate(before.find(station => station.id === branch.fromStationId)?.coordinate, after.find(station => station.id === branch.fromStationId)?.coordinate)) throw Error('분기역이 움직입니다.')
      }
      const next = { ...current, routes: current.routes.map(item => item.id === route.id ? route : item) }
      const settled = settleBranches(current, reconcileInterchanges(current, next, route.id))
      parseScenario(JSON.parse(JSON.stringify(settled)))
      const moved = stationMoves({ stations: before }, { stations: after })
      current = settled
      converted += routeConverted; failed += routeFailed; unmatched += routeUnmatched
      movedStations += moved.count; maxMoveMetres = Math.max(maxMoveMetres, moved.maxMetres)
    } catch { failed += routeConverted + routeFailed }
  }
  return { scenario: current, converted, failed, movedStations, maxMoveMetres, unmatched }
}

/** 변환 결과 안내(바꾼 구간이 없으면 빈 문자열). */
export function roadPathConversionMessage(result: { converted: number; failed: number; movedStations?: number; maxMoveMetres?: number; unmatched?: number }): string {
  const { converted, failed, movedStations = 0, maxMoveMetres = 0, unmatched = 0 } = result
  if (!converted && !failed) return ''
  const parts = [
    converted ? `도로 참고 경로 ${converted}구간을 손잡이로 고칠 수 있는 곡선으로 바꿨습니다.` : '',
    movedStations ? `그 구간의 역 ${movedStations}개가 새 선 위로 최대 약 ${Math.round(maxMoveMetres)}m 옮겨졌습니다.` : '',
    unmatched ? `구간 끝 ${unmatched}곳은 이웃 구간과 방향이 크게 달라 매끄럽게 잇지 못했습니다.` : '',
    failed ? `바꾸지 못한 ${failed}구간은 원래 꺾은선으로 두었습니다.` : '',
    converted ? '저장하면 바뀐 선형이 보관됩니다.' : '',
  ]
  return parts.filter(Boolean).join(' ')
}
