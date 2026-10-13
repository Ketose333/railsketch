import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Baseline } from './baseline'
import type { BaselineStation, RailLine, ScenarioRoute } from '../types'
import { schematicLayout, schematicStations, transferBadges, wrapBadgeText } from './schematicLayout'
import { cardLayout, exportBlockReason, presetSize, type PresetId, type Rect } from './routeImage'
import { LINE_COLORS, NEUTRAL_LINE_COLOR } from '../config'

const baseline: Baseline = { coverage: null, lines: [], stations: [], tracks: [], error: null }
const route = (count: number): ScenarioRoute => ({ id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, name: `정차역 ${i}`, coordinate: [127, 37], along: { segment: 0, t: i / Math.max(1, count - 1) } })) })
const measure = (text: string, size: number) => [...text].length * size
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('schematic layout (#75)', () => {
  it('keeps a short three-stop route on one line, with station names above and transfer badges below', () => {
    const input = route(3)
    input.stations[1].connectsToStationId = 'linked'
    const data = { stations: [{ id: 'linked', name: '기존역', lineIds: ['seoul-metro-1'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }] as RailLine[] }
    const diagram = schematicLayout(input, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    expect(diagram.rows).toBe(1)
    expect(diagram.columns).toBe(3)
    expect(new Set(diagram.stops.map(stop => stop.y)).size).toBe(1)
    expect(diagram.stops.every(stop => stop.label.y + stop.label.height < stop.y - diagram.radius)).toBe(true)
    expect(diagram.stops[1].badges.every(badge => badge.box.y > diagram.stops[1].y + diagram.transferRadius)).toBe(true)
    expect(diagram.stops.every(stop => stop.label.y + stop.label.height < diagram.legend.y)).toBe(true)
    expect(diagram.transferRadius).toBeGreaterThan(diagram.radius)
  })
  it('qualifies numeric badges across connected stops but ignores unexported regions', () => {
    const input = route(2)
    input.stations[0].connectsToStationId = 'capital'
    const provenance = { mode: 'urban' as const, status: 'operating' as const, geometry: null, geometryQuality: 'unknown' as const, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null, verifiedAt: '2026-10-03', note: '' }
    const capital = { ...provenance, id: 'seoul-metro-1', name: '수도권 전철 1호선', kind: 'service', number: '1', regionId: 'capital-area', regionName: '수도권' }
    const daejeon = { ...provenance, id: 'daejeon-line-1', name: '대전 도시철도 1호선', kind: 'service', number: '1', regionId: 'daejeon', regionName: '대전' }
    const data = { lines: [capital, daejeon] as RailLine[], stations: [
      { id: 'capital', name: '수도권역', lineIds: [capital.id], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null },
      { id: 'daejeon', name: '대전역', lineIds: [daejeon.id], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null },
    ] }
    const layout = () => schematicLayout(input, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    expect(layout().stops[0].badges[0].text).toBe('1')
    input.stations[1].connectsToStationId = 'daejeon'
    expect(layout().stops.map(stop => stop.badges[0].text)).toEqual(['수도권 1호선', '대전 1호선'])
    expect(layout().stops.map(stop => stop.badges[0].shape)).toEqual(['pill', 'pill'])
    delete input.stations[1].connectsToStationId
    input.stations.push({ id: 'off', name: '선 밖', coordinate: [127, 37], connectsToStationId: 'daejeon' })
    expect(layout().stops[0].badges[0].text).toBe('1')
    expect(layout().excluded).toBe(1)
  })
  it('keeps multi-digit numbers on one line inside exact circles', () => {
    const input = route(2)
    input.stations[0].connectsToStationId = 'linked'
    const line = { id: 'number12', name: '전철 12호선', kind: 'service', number: '12', regionId: 'test', regionName: '시험', status: 'operating' } as RailLine
    const linked = { lines: [line], stations: [{ id: 'linked', name: '기존역', lineIds: [line.id], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }] }
    const area = { x: 0, y: 0, width: 300, height: 400 }
    const diagram = schematicLayout(input, linked, area, 16, measure)
    const badge = diagram.stops[0].badges[0]
    expect(badge.text).toBe('12'); expect(badge.lines).toEqual(['12']); expect(badge.shape).toBe('circle')
    expect(badge.box.width).toBe(badge.box.height)
    expect(badge.box.width).toBeGreaterThan(measure('12', diagram.badgeSize))
    expect(badge.box.x).toBeGreaterThanOrEqual(area.x); expect(badge.box.x + badge.box.width).toBeLessThanOrEqual(area.width)
  })
  it.each(['kr15041300-seoul-metro-1-용산', 'kr15041487-korail-gyeongui-jungang-main-용산'])('shows both Yongsan lines from either facility without changing saved IDs: %s', connectedId => {
    const real = { lines: JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[], stations: JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[] }
    const stop = { ...route(2).stations[0], connectsToStationId: connectedId }
    const before = JSON.stringify({ stop, real })
    expect(transferBadges(stop, real).map(badge => badge.lineId).sort()).toEqual(['korail-gyeongui-jungang-main', 'seoul-metro-1'])
    expect(JSON.stringify({ stop, real })).toBe(before)
  })

  it('does not infer transfers from identical names or nearby coordinates', () => {
    const real = { lines: JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[], stations: JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[] }
    for (const id of ['seoul-metro-2-240', 'osm-daejeon-metro-1-355173698']) {
      const connected = real.stations.find(station => station.id === id)!
      expect(transferBadges({ ...route(2).stations[0], connectsToStationId: id }, real).map(badge => badge.lineId)).toEqual(connected.lineIds)
    }
    const connected = { ...real.stations.find(station => station.id === 'kr15041300-seoul-metro-1-용산')! }
    const impostor = { ...connected, id: 'unregistered-yongsan', lineIds: ['not-a-transfer'] }
    const linked = { lines: real.lines, stations: [connected, impostor] }
    expect(transferBadges({ ...route(2).stations[0], connectsToStationId: connected.id }, linked).map(badge => badge.lineId)).toEqual(['seoul-metro-1'])
  })

  it('deduplicates complex lines and tolerates a missing sibling facility', () => {
    const real = JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[]
    const first = real.find(station => station.id === 'kr15041300-seoul-metro-1-용산')!
    const second = real.find(station => station.id === 'kr15041487-korail-gyeongui-jungang-main-용산')!
    const stop = { ...route(2).stations[0], connectsToStationId: first.id }
    const linked = { lines: [], stations: [first, { ...second, lineIds: [...first.lineIds, ...second.lineIds, ...second.lineIds] }] }
    expect(transferBadges(stop, linked).map(badge => badge.lineId)).toEqual(['seoul-metro-1', 'korail-gyeongui-jungang-main'])
    expect(transferBadges(stop, { lines: [], stations: [first] }).map(badge => badge.lineId)).toEqual(first.lineIds)
  })

  it('wraps badge text without dropping spaces, Korean, emoji or punctuation', () => {
    const text = '경의선 서울역 지선 (서울역~문산) 🚆'
    const lines = wrapBadgeText(text, 60, text => [...text].length * 12)
    expect(lines.length).toBeGreaterThan(1)
    expect(lines.join('')).toBe(text)
    expect(lines.every(line => [...line].length * 12 <= 60)).toBe(true)
  })

  it('reduces candidate columns when 16 short station names leave less than one badge character', () => {
    const input = route(16)
    input.stations.forEach(stop => { stop.name = '역' })
    input.stations[0].connectsToStationId = 'connected'
    const linked = { stations: [{ id: 'connected', name: '기존역', lineIds: ['planned'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }], lines: [{ id: 'planned', name: '한글 환승 노선', status: 'concept' }] as RailLine[] }
    const card = cardLayout(1080, 1350)
    const diagram = schematicLayout(input, linked, card.map, card.labelSize, measure)
    expect(diagram.columns).toBeLessThan(16)
    expect(diagram.stops).toHaveLength(16)
    const badge = diagram.stops[0].badges[0]
    expect(badge.lines.join('')).toBe('한글 환승 노선')
    expect(badge.lines.every(line => measure(line, diagram.badgeSize) <= badge.box.width - diagram.badgeSize)).toBe(true)
    expect(badge.box.y + badge.box.height).toBeLessThanOrEqual(card.map.y + card.map.height)
  })

  it('fits the 16-stop browser fixture with real baseline names in the Instagram preset', () => {
    const input = route(16)
    const names = ['서울 출발', '시청', '광화문', '도심공원', '한강서쪽', '한강동쪽', '동부광장', '부발 연결', '새 정거장 9', '새 정거장 10', '긴 이름의 정거장', '문화거리', '중앙공원', '신도시입구', '북부광장', '끝 정거장']
    input.stations.forEach((stop, index) => { stop.name = names[index] })
    input.stations[0].connectsToStationId = 'seoul-metro-1-150'
    input.stations[7].connectsToStationId = 'kr15041486-korail-gyeonggang-부발'
    input.stations[11].connectsToStationId = 'kr15041487-korail-gyeongui-seoul-branch-서울'
    const real = { lines: JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[], stations: JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[] }
    // 읽기 쉬운 한글 폰트의 전각/영문/공백 폭을 나눠 실제 캔버스와 비슷하게 측정한다.
    const measured = (text: string, size: number) => [...text].reduce((width, char) => width + size * (/\s/.test(char) ? .35 : /[\x00-\x7f]/.test(char) ? .6 : .95), 0)
    const card = cardLayout(1080, 1350)
    const diagram = schematicLayout(input, real, card.map, card.labelSize, measured)
    expect(diagram.stops).toHaveLength(16)
    expect(diagram.stops[7].badges).toHaveLength(2)
    expect(diagram.stops[11].badges.find(badge => badge.lineId === 'korail-gyeongui-seoul-branch')!.text).toBe('경의선 서울지선')
    expect(diagram.stops[11].badges.find(badge => badge.lineId === 'korail-gyeongui-seoul-branch')!.lines.join('')).toBe('경의선 서울지선')
    expect(diagram.stops[7].badges.map(badge => badge.text)).toEqual(['경강선', '중부내륙선(시설)'])
    const badges = diagram.stops.flatMap(stop => stop.badges)
    for (const badge of badges) {
      expect(badge.lines.join('')).toBe(badge.text)
      expect(badge.lines.every(line => measured(line, diagram.badgeSize) <= badge.box.width - diagram.badgeSize)).toBe(true)
      expect(badge.box.height).toBeGreaterThanOrEqual(badge.lines.length * badge.lineHeight)
    }
    const boxes = diagram.stops.flatMap(stop => [stop.label, ...stop.badges.map(badge => badge.box)])
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x).toBeGreaterThanOrEqual(card.map.x)
      expect(boxes[i].y).toBeGreaterThanOrEqual(card.map.y)
      expect(boxes[i].x + boxes[i].width).toBeLessThanOrEqual(card.map.x + card.map.width)
      expect(boxes[i].y + boxes[i].height).toBeLessThanOrEqual(card.map.y + card.map.height)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false)
    }
    const rowYs = [...new Set(diagram.stops.map(stop => stop.y))]
    for (let i = 2; i < rowYs.length; i++) expect(rowYs[i] - rowYs[i - 1]).toBeCloseTo(rowYs[1] - rowYs[0])
  })
  it('sorts along positions without mutating input, excluding off-line stations', () => {
    const input = route(3)
    input.stations.reverse()
    input.stations.push({ id: 'outside', name: '선 밖', coordinate: [127, 37] })
    expect(schematicStations(input).map(stop => stop.id)).toEqual(['s0', 's1', 's2'])
    expect(input.stations[0].id).toBe('s2')
    expect(schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure).excluded).toBe(1)
  })

  it.each(['x', 'instagram', 'square', 'hires'] as PresetId[])('fits labels and transfer badges in %s with serpentine row turns', preset => {
    const input = route(16)
    input.stations[0].connectsToStationId = 'connected'
    const connected = { ...baseline, lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }, { id: 'future', name: '계획 노선', status: 'concept' }] as RailLine[], stations: [{ id: 'connected', name: '기존역', lineIds: ['seoul-metro-1', 'future'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }] }
    const size = presetSize(preset, { width: 1366, height: 768 }), card = cardLayout(size.width, size.height)
    const diagram = schematicLayout(input, connected, card.map, card.labelSize, measure)
    expect(diagram.rows).toBeGreaterThan(1)
    expect(diagram.stops[diagram.columns].x).toBe(diagram.stops[diagram.columns - 1].x)
    const boxes = diagram.stops.flatMap(stop => [stop.label, ...stop.badges.map(badge => badge.box)])
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x).toBeGreaterThanOrEqual(card.map.x)
      expect(boxes[i].y).toBeGreaterThanOrEqual(card.map.y)
      expect(boxes[i].x + boxes[i].width).toBeLessThanOrEqual(card.map.x + card.map.width)
      expect(boxes[i].y + boxes[i].height).toBeLessThanOrEqual(card.map.y + card.map.height)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false)
    }
    expect(diagram.stops[0].badges).toHaveLength(2)
  })

  it('preserves every linked line, fills inferred family colours without calling them official, and marks non-operating lines dashed', () => {
    const stop = route(2).stations[0]
    stop.connectsToStationId = 'connected'
    const linked = { ...baseline, stations: [{ id: 'connected', name: '기존역', lineIds: ['seoul-metro-1', 'korail-gyeongui-seoul-branch', 'unknown'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }, { id: 'korail-gyeongui-seoul-branch', name: '경의 지선', status: 'operating' }] as RailLine[] }
    const badges = transferBadges(stop, linked)
    expect(badges).toHaveLength(3)
    expect(badges[0]).toMatchObject({ text: '1', color: LINE_COLORS['seoul-metro-1'].color, dashed: false, official: true, filled: true })
    expect(badges[1]).toMatchObject({ text: '경의선 서울지선', color: LINE_COLORS['korail-gyeongui-jungang-main'].color, official: false, filled: true })
    expect(badges[2]).toMatchObject({ text: '노선 정보 없음', color: NEUTRAL_LINE_COLOR.planned, dashed: true, official: false, filled: false })
    expect(transferBadges(route(2).stations[0], linked)).toEqual([])
  })

  it('blocks export when station loading failed or a saved connection cannot be resolved', () => {
    const input = route(2)
    input.stations[0].connectsToStationId = 'missing'
    expect(() => transferBadges(input.stations[0], baseline)).toThrow('연결역 자료를 찾을 수 없어')
    const loaded = { ...baseline, stations: [{ id: 'different', name: '다른 역', lineIds: [], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }] }
    expect(() => transferBadges(input.stations[0], loaded)).toThrow('기존 역 연결을 확인해 주세요')
    expect(() => schematicLayout(input, loaded, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('연결역 자료를 찾을 수 없어')
  })

  it('blocks fewer than two stops and oversized inputs with explicit guidance', () => {
    expect(exportBlockReason([], 'schematic', route(1).stations)).toContain('2개 이상')
    expect(exportBlockReason([], 'schematic', route(2).stations)).toBeNull()
    expect(() => schematicLayout(route(1), baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('2개 이상')
    const long = route(2)
    long.stations[0].name = '역'.repeat(100)
    expect(() => schematicLayout(long, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('너무 길어')
    expect(() => schematicLayout(route(1000), baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('정차역이나 환승 노선이 많아')
    const linked = route(2)
    linked.stations[0].connectsToStationId = 'many'
    const many = { ...baseline, stations: [{ id: 'many', name: '환승', lineIds: Array.from({ length: 100 }, (_, i) => `l${i}`), coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }] }
    expect(() => schematicLayout(linked, many, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('정차역이나 환승 노선이 많아')
  })
})
