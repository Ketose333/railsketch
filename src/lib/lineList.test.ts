import { describe, expect, it } from 'vitest'
import { emphasizedLineId, groupLines, lineBounds, searchLines, stationBounds } from './lineList'
import type { RailLine, TrackSegment } from '../types'

const line = (id: string, name: string, mode: RailLine['mode'], status: RailLine['status'] = 'operating', extra: Partial<RailLine> = {}): RailLine => ({ id, name, mode, status, geometry: null, geometryQuality: 'unknown', sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-09-29', note: '', ...extra })
const lines = [
  line('ktx', '경부고속선', 'high_speed'), line('gyeongbu', '경부선', 'conventional'), line('m2', '2호선', 'urban'), line('m1', '1호선', 'urban'),
  line('gtxa', 'GTX-A', 'regional', 'construction'), line('gtxb', 'GTX-B', 'regional', 'construction'), line('sinbundang', '신분당선', 'urban', 'concept'),
]

describe('searchLines', () => {
  it('finds both plain and region-qualified PNG aliases alongside formal names', () => {
    const capital = { ...line('seoul-metro-1', '수도권 전철 1호선', 'regional'), kind: 'service' as const, number: '1', regionId: 'capital-area', regionName: '수도권' }
    const daejeon = { ...line('daejeon-line-1', '대전 도시철도 1호선', 'urban'), kind: 'service' as const, number: '1', regionId: 'daejeon', regionName: '대전' }
    const input = [capital, daejeon]
    expect(searchLines(input, '1호선')).toHaveLength(2)
    expect(searchLines(input, '수도권 1호선').map(item => item.id)).toEqual([capital.id])
    expect(searchLines(input, '대전 1호선').map(item => item.id)).toEqual([daejeon.id])
    expect(searchLines(input, '대전 도시철도').map(item => item.id)).toEqual([daejeon.id])
  })
  it('searches both short display names and full original names', () => {
    const input = [line('korail-gyeongui-jungang-main', '경의·중앙선 (문산~용문·지평)', 'regional'), line('seoul-net3-gangbuk-hoengdan', '강북횡단선 (서울 3차 도시철도망 계획안)', 'urban', 'concept')]
    for (const query of ['경의중앙선', '문산~용문', 'korail-gyeongui-jungang-main']) expect(searchLines(input, query).map(line => line.id)).toEqual(['korail-gyeongui-jungang-main'])
    for (const query of ['강북횡단선(3차)', '도시철도망 계획안']) expect(searchLines(input, query).map(line => line.id)).toEqual(['seoul-net3-gangbuk-hoengdan'])
  })
  it('matches name, id and mode label ignoring case and spaces', () => {
    expect(searchLines(lines, 'gtx').map(item => item.id)).toEqual(['gtxa', 'gtxb'])
    expect(searchLines(lines, ' 경부 ').map(item => item.id)).toEqual(['ktx', 'gyeongbu'])
    expect(searchLines(lines, '도시 철도').map(item => item.id)).toEqual(['m2', 'm1', 'sinbundang'])
    expect(searchLines(lines, 'M1').map(item => item.id)).toEqual(['m1'])
  })
  it('returns everything for an empty query and nothing for no match', () => {
    expect(searchLines(lines, '')).toHaveLength(lines.length)
    expect(searchLines(lines, '없는노선')).toEqual([])
  })
})

describe('groupLines', () => {
  it('groups by status in the fixed status order and sorts by mode then name', () => {
    const groups = groupLines(lines, '')
    expect(groups.map(group => group.status)).toEqual(['operating', 'construction', 'approved', 'basic_plan', 'network_plan', 'concept'])
    expect(groups[0].lines.map(item => item.id)).toEqual(['m1', 'm2', 'gyeongbu', 'ktx'])
    expect(groups[1].lines.map(item => item.id)).toEqual(['gtxa', 'gtxb'])
  })
  it('keeps the unfiltered total while filtering the shown lines', () => {
    const [operating] = groupLines(lines, '경부')
    expect(operating.total).toBe(4)
    expect(operating.lines.map(item => item.id)).toEqual(['gyeongbu', 'ktx'])
  })
})

describe('lineBounds', () => {
  const track = (id: string, coordinates: [number, number][]): TrackSegment => ({ id, geometry: { type: 'LineString', coordinates }, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: '2026-01-01', railway: 'rail', osmWayId: 1 })
  it('prefers verified physical tracks, then the line geometry, else null', () => {
    const withTracks = line('a', 'a', 'urban', 'operating', { trackSegmentIds: ['t1', 't2'], geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } })
    expect(lineBounds(withTracks, [track('t1', [[127, 37], [127.1, 37.05]]), track('t2', [[126.9, 37.1], [127, 37]]), track('other', [[0, 0], [5, 5]])])).toEqual([126.9, 37, 127.1, 37.1])
    expect(lineBounds(line('b', 'b', 'urban', 'operating', { geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] } }), [])).toEqual([127, 37, 128, 38])
    expect(lineBounds(line('c', 'c', 'urban'), [])).toBeNull()
  })
})

describe('stationBounds (#65 solo view fallback)', () => {
  const station = (id: string, lineIds: string[], coordinate: [number, number] | null) => ({ id, name: id, lineIds, coordinate, sourceName: 's', sourceUrl: 'https://example.org', sourceDate: null })
  it('frames the located stations of an unmapped line and ignores others', () => {
    const stations = [station('a', ['x'], [127, 37]), station('b', ['x', 'y'], [127.2, 37.1]), station('c', ['x'], null), station('d', ['y'], [128, 38])]
    expect(stationBounds(stations, 'x')).toEqual([127, 37, 127.2, 37.1])
    expect(stationBounds(stations, 'z')).toBeNull()
  })
})

describe('emphasizedLineId with solo view (#65)', () => {
  const visibleAll = { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }
  const all = [line('a', 'A선', 'urban'), line('b', 'B선', 'urban'), line('c', 'C선', 'urban', 'concept')]
  it('does not let another line emphasis dim the solo line', () => {
    expect(emphasizedLineId(all, 'a', visibleAll, 'b')).toBeNull()
    expect(emphasizedLineId(all, 'b', visibleAll, 'b')).toBe('b')
  })
  it('keeps the existing visibility rule outside solo view', () => {
    expect(emphasizedLineId(all, 'a', visibleAll, null)).toBe('a')
    expect(emphasizedLineId(all, 'c', { ...visibleAll, concept: false }, null)).toBeNull()
    expect(emphasizedLineId(all, 'c', { ...visibleAll, concept: false }, 'c')).toBe('c')
    expect(emphasizedLineId(all, null, visibleAll, 'b')).toBeNull()
    expect(emphasizedLineId(all, 'a', visibleAll, 'missing')).toBe('a')
  })
})
