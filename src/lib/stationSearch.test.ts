import { describe, expect, it } from 'vitest'
import { existingStationPickAction, formatDistance, nearestExistingStation, searchStations, stationLineNames } from './stationSearch'
import type { BaselineStation, RailLine } from '../types'

const line = (id: string, name: string) => ({ id, name } as RailLine)
const station = (id: string, name: string, lineIds: string[], coordinate: BaselineStation['coordinate']) =>
  ({ id, name, lineIds, coordinate, sourceName: '원장', sourceUrl: 'https://example.org', sourceDate: null })

describe('station search', () => {
  const lines = [line('l1', '경의중앙선'), line('l2', '공항철도')]
  const stations = [station('a', '서울역', ['l1'], [126.97, 37.55]), station('b', '서울역', ['l2'], null), station('c', '홍대입구', ['l2'], [126.92, 37.56])]

  it('keeps same-name facilities separate by ID and includes stations without coordinates', () => {
    expect(searchStations(stations, lines, '서울역').map(item => [item.id, item.coordinate])).toEqual([
      ['a', [126.97, 37.55]], ['b', null],
    ])
  })

  it('finds stations by serving line name while respecting result limit', () => {
    expect(searchStations(stations, lines, '공항철도').map(item => item.id)).toEqual(['b', 'c'])
    expect(searchStations(stations, lines, '공항철도', 1).map(item => item.id)).toEqual(['b'])
    expect(searchStations(stations, lines, '  ')).toEqual([])
  })

  it('keeps an exact station-name match ahead of more than 40 line-name matches', () => {
    const longLine = [line('gyeongui', '경의·중앙선 (문산~용문·지평)')]
    const lineMatches = Array.from({ length: 45 }, (_, index) => station(`ordinary-${index}`, `일반역 ${index}`, ['gyeongui'], [126.97, 37.55]))
    const all = [...lineMatches, station('contains', '남지평', [], null), station('prefix', '지평역', [], null), station('exact', '지평', ['gyeongui'], null)]
    const matches = searchStations(all, longLine, '지평')
    expect(matches).toHaveLength(40)
    expect(matches.slice(0, 3).map(item => item.id)).toEqual(['exact', 'prefix', 'contains'])
    expect(matches[3].id).toBe('ordinary-0')
  })

  it('retains unknown line IDs instead of presenting an invented line name', () => {
    expect(stationLineNames(station('x', '역', ['missing'], null), lines)).toEqual(['missing'])
  })

  it('connects a search result to the selected virtual station in connect mode', () => {
    expect(existingStationPickAction('connect', 'station')).toBe('connect')
    expect(existingStationPickAction('connect', null)).toBe('select-virtual-first')
    expect(existingStationPickAction('select', 'station')).toBe('inspect')
  })
})

describe('nearest existing station (#90)', () => {
  const stations = [station('far', '먼 역', [], [127.1, 37.5]), station('near', '가까운 역', [], [127.003, 37.5]), station('none', '좌표 없음', [], null), station('tie-b', '동점 B', [], [126.997, 37.5])]
  it('picks the closest station with coordinates inside the limit and breaks ties by id', () => {
    const result = nearestExistingStation(stations, [127, 37.5])!
    expect(result.station.id).toBe('near')
    // 거리가 정확히 같으면 입력 순서와 무관하게 역 ID 순.
    const same = [station('b', '나', [], [127.003, 37.5]), station('a', '가', [], [127.003, 37.5])]
    expect(nearestExistingStation(same, [127, 37.5])!.station.id).toBe('a')
    expect(nearestExistingStation([...same].reverse(), [127, 37.5])!.station.id).toBe('a')
    expect(result.metres).toBeGreaterThan(250)
    expect(result.metres).toBeLessThan(280)
    expect(nearestExistingStation(stations, [128, 38])).toBeNull()
    expect(nearestExistingStation([station('only', '역', [], null)], [127, 37.5])).toBeNull()
  })
  it('formats metres and kilometres for the inspector', () => {
    expect(formatDistance(4)).toBe('10m 이내')
    expect(formatDistance(264)).toBe('260m')
    expect(formatDistance(999)).toBe('1km')
    expect(formatDistance(1430)).toBe('1.4km')
    expect(formatDistance(2960)).toBe('3km')
  })
})
