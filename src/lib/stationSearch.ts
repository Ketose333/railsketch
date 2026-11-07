import type { BaselineStation, RailLine } from '../types'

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

