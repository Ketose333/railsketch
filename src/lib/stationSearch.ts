import type { BaselineStation, Coordinate, RailLine } from '../types'
import { radialDistance } from './coverageScope'

/** 검색 결과는 역 ID를 유지한다. 동명이역과 좌표가 없는 역도 조회 대상이다. */
export function searchStations(stations: BaselineStation[], lines: RailLine[], query: string, limit = 40): BaselineStation[] {
  const term = query.trim().toLocaleLowerCase('ko-KR')
  if (!term || limit <= 0) return []
  const lineNames = new Map(lines.map(line => [line.id, line.name.toLocaleLowerCase('ko-KR')]))
  return stations.map((station, index) => {
    const name = station.name.toLocaleLowerCase('ko-KR')
    const rank = name === term ? 0 : name.startsWith(term) ? 1 : name.includes(term) ? 2 :
      station.lineIds.some(id => lineNames.get(id)?.includes(term)) ? 3 : 4
    return { station, index, rank }
  }).filter(result => result.rank < 4)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map(result => result.station)
}

export function stationLineNames(station: BaselineStation, lines: RailLine[]): string[] {
  const names = new Map(lines.map(line => [line.id, line.name]))
  return station.lineIds.map(id => names.get(id) ?? id)
}

/** 연결 모드의 검색 결과는 상세 조회와 함께 연결 대상으로 확정한다. */
export function existingStationPickAction(mode: string, selectedKind: string | null): 'connect' | 'inspect' | 'select-virtual-first' {
  if (mode !== 'connect') return 'inspect'
  return selectedKind === 'station' ? 'connect' : 'select-virtual-first'
}

/** 가까운 기존 역 제안 범위(#90). 이보다 멀면 제안하지 않는다. */
export const NEAREST_EXISTING_LIMIT_METRES = 3000

/** 좌표가 있는 기준망 역 중 가장 가까운 역과 거리. 제안만 하며 자동으로 연결하지 않는다(명시 환승 원칙). */
export function nearestExistingStation(stations: readonly BaselineStation[], point: Coordinate, limitMetres = NEAREST_EXISTING_LIMIT_METRES): { station: BaselineStation; metres: number } | null {
  let best: { station: BaselineStation; metres: number } | null = null
  for (const station of stations) {
    if (!station.coordinate) continue
    const metres = radialDistance(point, station.coordinate)
    if (metres <= limitMetres && (!best || metres < best.metres || metres === best.metres && station.id < best.station.id)) best = { station, metres }
  }
  return best
}

/** 10m 미만은 '10m 이내', 1km 미만은 10m 단위, 그 이상은 0.1km 단위. */
export function formatDistance(metres: number): string {
  if (metres < 10) return '10m 이내'
  const rounded = Math.round(metres / 10) * 10
  return rounded < 1000 ? `${rounded.toLocaleString('ko-KR')}m` : `${(Math.round(metres / 100) / 10).toLocaleString('ko-KR')}km`
}
