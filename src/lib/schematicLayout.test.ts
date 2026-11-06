import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Baseline } from './baseline'
import type { BaselineStation, RailLine, ScenarioRoute } from '../types'
import { schematicLayout } from './schematicLayout'
import { diagramLineName, EXPRESS_COLORS, EXPRESS_LOCAL_TEXT, schematicStations, stationLabelLines, terminalBadgeLines, transferBadges, wrapBadgeText } from './diagramGrammar'
import { cardLayout, exportBlockReason, presetSize, type PresetId, type Rect } from './routeImage'
import { LINE_COLORS, NEUTRAL_LINE_COLOR } from '../config'

const baseline: Baseline = { coverage: null, lines: [], stations: [], tracks: [], error: null }
const route = (count: number): ScenarioRoute => ({ id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, name: `정차역 ${i}`, coordinate: [127, 37], along: { segment: 0, t: i / Math.max(1, count - 1) } })) })
const measure = (text: string, size: number) => [...text].length * size
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('schematic layout (#75)', () => {
  it('keeps a short three-stop route in one column with names right of the line and a 45° transfer mark to the left', () => {
    const input = route(3)
    input.stations[1].connectsToStationId = 'linked'
    const data = { stations: [{ id: 'linked', name: '기존역', lineIds: ['seoul-metro-1'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }] as RailLine[] }
    const diagram = schematicLayout(input, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    expect(diagram.columns).toBe(1)
    expect(diagram.rows).toBe(3)
    expect(new Set(diagram.stops.map(stop => stop.x)).size).toBe(1)
    expect(diagram.stops.every(stop => stop.label.x > stop.x + diagram.transferRadius)).toBe(true)
    const [mark] = diagram.stops[1].marks, center = diagram.stops[1]
    expect(mark.from.x).toBeLessThan(center.x); expect(mark.from.y).toBeGreaterThan(center.y)
    expect(mark.to.x).toBeGreaterThan(center.x); expect(mark.to.y).toBeLessThan(center.y)
    expect(mark.to.x - mark.from.x).toBeCloseTo(mark.from.y - mark.to.y)
    expect(diagram.stops[1].markLabels.map(text => text.text)).toEqual(['1'])
    expect(diagram.stops[1].markLabels.every(text => text.box.x + text.box.width < mark.from.x)).toBe(true)
    expect(diagram.stops.every(stop => stop.label.y + stop.label.height < diagram.legend.y)).toBe(true)
    expect(diagram.terminals).toHaveLength(2)
    expect(diagram.terminals[0].y).toBeLessThan(diagram.stops[0].y); expect(diagram.terminals[1].y).toBeGreaterThan(diagram.stops[2].y)
    expect(diagram.transferRadius).toBeGreaterThan(diagram.radius)
  })
  it('keeps a lone bar symmetric like the reference and trims stacked bars before they enter the station name (#97)', () => {
    const lines = Array.from({ length: 5 }, (_, k) => ({ id: `seoul-metro-${k + 1}`, name: `${k + 1}호선`, status: 'operating' })) as RailLine[]
    const stations: BaselineStation[] = lines.map((line, k) => ({ id: `e${k}`, name: '기존역', lineIds: [line.id], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }))
    const input = route(3)
    input.stations[0].connectsToStationId = 'e0'
    input.stations[1].connectsToStationId = 'e0'
    const many = schematicLayout(input, { stations, lines }, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    const lone = many.stops[0], [bar] = lone.marks
    expect(Math.hypot(bar.from.x - lone.x, bar.from.y - lone.y)).toBeCloseTo(Math.hypot(bar.to.x - lone.x, bar.to.y - lone.y), 6)
    expect(Math.hypot(bar.to.x - lone.x, bar.to.y - lone.y)).toBeCloseTo(16 * 1.46, 6)
    // 한 역에 5개 노선: 기존 역 5개에 각각 연결한 것처럼 표식을 늘린다.
    const crowded = route(3)
    for (const station of crowded.stations) station.connectsToStationId = undefined
    const hub: BaselineStation = { id: 'hub', name: '허브', lineIds: lines.map(line => line.id), coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }
    crowded.stations[1].connectsToStationId = 'hub'
    const diagram = schematicLayout(crowded, { stations: [hub], lines }, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    const stop = diagram.stops[1]
    expect(stop.marks).toHaveLength(5)
    const keepOut = { x: stop.label.x - 16 * .15, y: stop.label.y + 16 * .2, width: stop.label.width + 16 * .15, height: stop.label.height - 16 * .4 }
    for (const mark of stop.marks) for (let k = 0; k <= 40; k++) {
      const p = { x: mark.from.x + (mark.to.x - mark.from.x) * k / 40, y: mark.from.y + (mark.to.y - mark.from.y) * k / 40 }
      expect(p.x >= keepOut.x && p.x <= keepOut.x + keepOut.width && p.y >= keepOut.y && p.y <= keepOut.y + keepOut.height).toBe(false)
    }
    expect(stop.marks.some(mark => Math.hypot(mark.to.x - stop.x, mark.to.y - stop.y) < 16 * 1.46 - 1)).toBe(true)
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
    expect(layout().stops[0].marks[0].text).toBe('1')
    input.stations[1].connectsToStationId = 'daejeon'
    expect(layout().stops.map(stop => stop.marks[0].text)).toEqual(['수도권 1호선', '대전 1호선'])
    expect(layout().stops.map(stop => stop.markLabels[0].text)).toEqual(['수도권 1호선', '대전 1호선'])
    delete input.stations[1].connectsToStationId
    input.stations.push({ id: 'off', name: '선 밖', coordinate: [127, 37], connectsToStationId: 'daejeon' })
    expect(layout().stops[0].marks[0].text).toBe('1')
    expect(layout().excluded).toBe(1)
  })
  it('keeps multi-digit line numbers as one large label inside the drawing', () => {
    const input = route(2)
    input.stations[0].connectsToStationId = 'linked'
    const line = { id: 'number12', name: '전철 12호선', kind: 'service', number: '12', regionId: 'test', regionName: '시험', status: 'operating' } as RailLine
    const linked = { lines: [line], stations: [{ id: 'linked', name: '기존역', lineIds: [line.id], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }] }
    const area = { x: 0, y: 0, width: 300, height: 400 }
    const diagram = schematicLayout(input, linked, area, 16, measure)
    const [label] = diagram.stops[0].markLabels
    expect(label.text).toBe('12'); expect(label.size).toBeGreaterThan(diagram.fontSize)
    expect(label.box.width).toBe(Math.ceil(measure('12', label.size)))
    expect(label.box.x).toBeGreaterThanOrEqual(area.x); expect(label.box.x + label.box.width).toBeLessThanOrEqual(area.width)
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

  it('wraps 16 short stops into columns and keeps a long transfer line name whole', () => {
    const input = route(16)
    input.stations.forEach(stop => { stop.name = '역' })
    input.stations[0].connectsToStationId = 'connected'
    const linked = { stations: [{ id: 'connected', name: '기존역', lineIds: ['planned'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }], lines: [{ id: 'planned', name: '한글 환승 노선', status: 'concept' }] as RailLine[] }
    const card = cardLayout(1200, 675)
    const diagram = schematicLayout(input, linked, card.map, card.labelSize, measure)
    expect(diagram.columns).toBeGreaterThan(1)
    expect(diagram.stops).toHaveLength(16)
    expect(diagram.stops[0].marks[0].dashed).toBe(true)
    const [label] = diagram.stops[0].markLabels
    expect(label.text).toBe('한글 환승 노선')
    expect(label.box.x).toBeGreaterThanOrEqual(card.map.x)
    expect(label.box.y + label.box.height).toBeLessThanOrEqual(card.map.y + card.map.height)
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
    expect(diagram.stops[7].marks).toHaveLength(2)
    expect(diagram.stops[11].marks.find(mark => mark.lineId === 'korail-gyeongui-seoul-branch')!.text).toBe('경의선 서울지선')
    // 실제 노선도처럼 서울역 지선도 경의중앙 계통으로 표기한다.
    expect(diagram.stops[11].markLabels.map(text => text.text)).toContain('경의중앙')
    expect(diagram.stops[7].marks.map(mark => mark.text)).toEqual(['경강선', '중부내륙선(시설)'])
    // 계통 약칭이 없는 시설 표기는 원문 그대로 둔다.
    expect(diagram.stops[7].markLabels.map(text => text.text)).toEqual(['경강', '중부내륙선(시설)'])
    const boxes = diagram.stops.flatMap(stop => [stop.label, ...stop.markLabels.map(text => text.box)])
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x).toBeGreaterThanOrEqual(card.map.x)
      expect(boxes[i].y).toBeGreaterThanOrEqual(card.map.y)
      expect(boxes[i].x + boxes[i].width).toBeLessThanOrEqual(card.map.x + card.map.width)
      expect(boxes[i].y + boxes[i].height).toBeLessThanOrEqual(card.map.y + card.map.height)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false)
    }
    const rowYs = [...new Set(diagram.stops.map(stop => stop.y))].sort((a, b) => a - b)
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

  it.each(['x', 'instagram', 'square', 'hires'] as PresetId[])('fits labels and transfer labels in %s with serpentine column turns', preset => {
    const input = route(16)
    input.stations[0].connectsToStationId = 'connected'
    const connected = { ...baseline, lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }, { id: 'future', name: '계획 노선', status: 'concept' }] as RailLine[], stations: [{ id: 'connected', name: '기존역', lineIds: ['seoul-metro-1', 'future'], coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }] }
    const size = presetSize(preset, { width: 1366, height: 768 }), card = cardLayout(size.width, size.height)
    const diagram = schematicLayout(input, connected, card.map, card.labelSize, measure)
    expect(diagram.rows).toBeGreaterThan(1)
    // 세로 열을 아래로 내려간 뒤 같은 높이에서 다음 열로 올라간다.
    if (diagram.columns > 1) expect(diagram.stops[diagram.rows].y).toBe(diagram.stops[diagram.rows - 1].y)
    const boxes = diagram.stops.flatMap(stop => [stop.label, ...stop.markLabels.map(text => text.box)])
    for (let i = 0; i < boxes.length; i++) {
      expect(boxes[i].x).toBeGreaterThanOrEqual(card.map.x)
      expect(boxes[i].y).toBeGreaterThanOrEqual(card.map.y)
      expect(boxes[i].x + boxes[i].width).toBeLessThanOrEqual(card.map.x + card.map.width)
      expect(boxes[i].y + boxes[i].height).toBeLessThanOrEqual(card.map.y + card.map.height)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false)
    }
    expect(diagram.stops[0].marks).toHaveLength(2)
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

  it('draws express stops only at stopping stations on a thin parallel line to the right of travel', () => {
    const input = route(9)
    const diagram = schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 420 }, 16, measure, [{ name: '급행', stopStationIds: ['s0', 's3', 's5', 's8', 'unknown'] }])
    expect(diagram.columns).toBeGreaterThan(1)
    const [express] = diagram.express, stops = [0, 3, 5, 8].map(index => diagram.stops[index])
    expect(express.stops).toHaveLength(4)
    express.stops.forEach((point, index) => {
      expect(point.y).toBeCloseTo(stops[index].y, 8)
      expect(Math.abs(point.x - stops[index].x)).toBeCloseTo(express.offset, 8)
      // 내려가는 열은 서쪽(왼쪽), 올라가는 열은 동쪽(오른쪽)이 진행 방향 오른쪽이다.
      const downward = Math.floor([0, 3, 5, 8][index] / diagram.rows) % 2 === 0
      expect(point.x < stops[index].x).toBe(downward)
    })
    expect(express.labels.map(label => label.text)).toEqual(['정차역 0~정차역 8 급행'])
    expect(diagram.stops.slice(1, 3).every(stop => express.stops.every(point => Math.abs(point.y - stop.y) > 1e-7 || Math.abs(point.x - stop.x) > express.offset + 1))).toBe(true)
    expect(express.vertices[0].y).toBeCloseTo(diagram.stops[0].y, 8)
    expect(diagram.express.length).toBe(1)
    expect(schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure, [{ name: '급행', stopStationIds: ['s4'] }]).express).toEqual([])
  })
  it('labels transfers by line family like real diagrams and merges one family at one station', () => {
    expect(diagramLineName({ lineId: 'korail-gyeongui-seoul-branch', text: '경의선 서울지선' })).toBe('경의중앙')
    expect(diagramLineName({ lineId: 'arex-airport-railroad', text: '공항철도' })).toBe('공항')
    expect(diagramLineName({ lineId: 'seoul-metro-4', text: '4' })).toBe('4')
    expect(diagramLineName({ lineId: 'unknown', text: '한글 환승 노선' })).toBe('한글 환승 노선')
    expect(terminalBadgeLines('4호선')).toEqual(['4'])
    expect(terminalBadgeLines('수인분당선')).toEqual(['수인', '분당'])
    const input = route(2)
    input.stations[0].connectsToStationId = 'seoul'
    const lines = [{ id: 'korail-gyeongui-jungang-main', name: '경의중앙선', status: 'operating' }, { id: 'korail-gyeongui-seoul-branch', name: '경의선 서울역 지선', status: 'operating' }, { id: 'arex-airport-railroad', name: '공항철도', status: 'operating' }] as RailLine[]
    const data = { lines, stations: [{ id: 'seoul', name: '서울역', lineIds: lines.map(line => line.id), coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }] }
    const diagram = schematicLayout(input, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    expect(diagram.stops[0].markLabels.map(text => text.text)).toEqual(['경의중앙', '공항'])
    expect(diagram.stops[0].marks).toHaveLength(2)
    expect(transferBadges(input.stations[0], data)).toHaveLength(3)
    // 같은 이름의 새 노선이 한 역에서만 이어지면 실제 환승이므로 그대로 표시한다.
    expect(schematicLayout({ ...input, name: '경의중앙선' }, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure).stops[0].markLabels.map(text => text.text)).toEqual(['경의중앙', '공항'])
    // 기존 노선을 옮긴 노선(연결한 모든 역에 같은 계통)은 자기 노선 표식을 빼되 연결 자료는 그대로 둔다.
    const copied = { ...input, name: '경의중앙선', stations: input.stations.map(stop => ({ ...stop, connectsToStationId: 'seoul' })) }
    expect(schematicLayout(copied, data, { x: 0, y: 0, width: 900, height: 600 }, 16, measure).stops.map(stop => stop.markLabels.map(text => text.text))).toEqual([['공항'], ['공항']])
    expect(input.stations[0].connectsToStationId).toBe('seoul')
  })
  it('wraps only names of seven or more characters at a meaningful boundary, like the reference diagrams', () => {
    expect(stationLabelLines('디지털미디어시티')).toEqual(['디지털', '미디어시티'])
    expect(stationLabelLines('동대문역사문화공원')).toEqual(['동대문역사', '문화공원'])
    expect(stationLabelLines('남동인더스파크')).toEqual(['남동', '인더스파크'])
    expect(stationLabelLines('압구정로데오')).toEqual(['압구정로데오'])
    expect(stationLabelLines('중앙보훈병원')).toEqual(['중앙보훈병원'])
    expect(stationLabelLines('새 도시 중앙 광장')).toEqual(['새 도시', '중앙 광장'])
    expect(stationLabelLines('가나다라마바사아')).toEqual(['가나다라', '마바사아'])
    const input = route(3); input.stations[1].name = '디지털미디어시티'
    const diagram = schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)
    const stop = diagram.stops[1]
    expect(stop.labelLines).toEqual(['디지털', '미디어시티'])
    expect(stop.label.width).toBe(measure('미디어시티', 16))
    expect(stop.label.y + stop.label.height / 2).toBeCloseTo(stop.y, 8)
    expect(stop.label.y + stop.label.height).toBeLessThan(diagram.stops[2].label.y)
  })
  it('stops drawing the express where it becomes all-stop, joining the main line with an “after this all stations” note', () => {
    const input = route(10)
    // 0~3 각역정차 후 4·7·9만 정차: 3에서 본선과 합류한다.
    const diagram = schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 900 }, 16, measure, [{ name: '급행', stopStationIds: ['s0', 's1', 's2', 's3', 's5', 's7', 's9'] }, { name: '특급', stopStationIds: ['s0', 's4', 's9'] }])
    const [express, rapid] = diagram.express
    expect(express.color).toBe(EXPRESS_COLORS[0]); expect(rapid.color).toBe(EXPRESS_COLORS[1])
    expect(express.entry![0]).toEqual({ x: diagram.stops[3].x, y: diagram.stops[3].y })
    expect(express.stops.map(point => point.y)).toEqual([5, 7, 9].map(index => diagram.stops[index].y))
    expect(express.labels.map(label => label.text)).toEqual([EXPRESS_LOCAL_TEXT, '정차역 0~정차역 9 급행'])
    expect(rapid.entry).toBeUndefined(); expect(rapid.stops).toHaveLength(3)
    // 모든 역에 서는 계통은 일반과 같으므로 급행선으로 그리지 않는다.
    expect(schematicLayout(input, baseline, { x: 0, y: 0, width: 900, height: 900 }, 16, measure, [{ name: '급행', stopStationIds: input.stations.map(stop => stop.id) }]).express).toEqual([])
  })
  it('draws at most four express services and keeps stacked notes clear of the next station label', () => {
    const input = route(12)
    const skip = (offset: number) => input.stations.filter((_, index) => index === 0 || index === 11 || index % 4 === offset).map(stop => stop.id)
    const services = [0, 1, 2, 3, 0].map((offset, k) => ({ name: `급행${k}`, stopStationIds: skip(offset) }))
    const diagram = schematicLayout(input, baseline, { x: 0, y: 0, width: 1200, height: 900 }, 16, measure, services)
    expect(diagram.express.map(line => line.name)).toEqual(['급행0', '급행1', '급행2', '급행3'])
    // 같은 종점 역에 쌓인 운행 구간 표시가 다음 역 이름과 겹치지 않는다.
    const labels = diagram.express.flatMap(line => line.labels.map(label => label.box))
    const names = diagram.stops.map(stop => stop.label)
    for (const box of labels) for (const name of names) if (name !== diagram.stops[0].label && name !== diagram.stops[11].label) expect(overlaps(box, name)).toBe(false)
    for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) expect(overlaps(labels[i], labels[j])).toBe(false)
  })
  it('blocks fewer than two stops and oversized inputs with explicit guidance', () => {
    expect(exportBlockReason([], 'schematic', route(1).stations)).toContain('2개 이상')
    expect(exportBlockReason([], 'schematic', route(2).stations)).toBeNull()
    expect(() => schematicLayout(route(1), baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('2개 이상')
    const long = route(2)
    long.stations[0].name = '역'.repeat(200)
    expect(() => schematicLayout(long, baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('너무 길어')
    expect(() => schematicLayout(route(1000), baseline, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('정차역이나 환승 노선이 많아')
    const linked = route(2)
    linked.stations[0].connectsToStationId = 'many'
    const many = { ...baseline, stations: [{ id: 'many', name: '환승', lineIds: Array.from({ length: 100 }, (_, i) => `l${i}`), coordinate: null, sourceName: 'OSM', sourceUrl: 'https://osm.org', sourceDate: null }] }
    expect(() => schematicLayout(linked, many, { x: 0, y: 0, width: 900, height: 600 }, 16, measure)).toThrow('정차역이나 환승 노선이 많아')
  })
})

describe('virtual interchange marks (#76)', () => {
  const peer = (id: string, name: string, color: string | undefined, interchangeIds: (string | undefined)[]): ScenarioRoute => ({ ...route(interchangeIds.length), id, name, ...(color ? { color } : {}),
    stations: route(interchangeIds.length).stations.map((station, i) => ({ ...station, id: `${id}-${i}`, ...(interchangeIds[i] ? { interchangeId: interchangeIds[i] } : {}) })) })
  const area = { x: 0, y: 0, width: 900, height: 600 }

  it('marks other virtual routes sharing the interchange with their color and diagram name', () => {
    const input = route(3)
    input.stations[1].interchangeId = 'x1'
    const peers = [input, peer('b', '도심관통선', '#c2185b', [undefined, 'x1']), peer('c', '10호선', '#6a3fb5', ['x1', undefined]), peer('d', '무관선', '#123456', ['x9', undefined])]
    const diagram = schematicLayout(input, baseline, area, 16, measure, [], peers)
    const marks = diagram.stops[1].marks
    expect(marks.map(mark => [mark.text, mark.color, mark.dashed, mark.filled])).toEqual([['도심관통선', '#c2185b', false, true], ['10', '#6a3fb5', false, true]])
    expect(diagram.stops[1].markLabels.map(text => text.text)).toEqual(['도심관통', '10'])
    expect(diagram.stops[0].marks).toEqual([]); expect(diagram.stops[2].marks).toEqual([])
  })

  it('lists existing-line marks before virtual ones, once per peer route, and ignores the route itself', () => {
    const input = route(2)
    input.stations[0].interchangeId = 'x1'
    input.stations[0].connectsToStationId = 'linked'
    const data = { stations: [{ id: 'linked', name: '기존역', lineIds: ['seoul-metro-1'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }] as RailLine[] }
    // 같은 노선 안의 다른 역이 같은 환승 묶음을 써도 자기 노선은 표식에 넣지 않는다. 한 노선의 두 역이 같은 묶음이면 표식은 하나다.
    const self = { ...input, stations: [...input.stations, { id: 'loop', name: '순환', coordinate: [127, 37] as [number, number], interchangeId: 'x1' }] }
    const diagram = schematicLayout(self, data, area, 16, measure, [], [self, peer('b', '연결선', undefined, ['x1', 'x1'])])
    expect(diagram.stops[0].marks.map(mark => mark.text)).toEqual(['1', '연결선'])
    expect(diagram.stops[0].marks[1].lineId).not.toBe(diagram.stops[0].marks[0].lineId)
  })

  it('skips peers that only list the station off their line, share the route name, or repeat a shown name', () => {
    const input = route(2)
    input.name = '서부순환선'
    input.stations[0].interchangeId = 'x1'
    input.stations[0].connectsToStationId = 'linked'
    const data = { stations: [{ id: 'linked', name: '기존역', lineIds: ['seoul-metro-1'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org', sourceDate: null }], lines: [{ id: 'seoul-metro-1', name: '1호선', status: 'operating' }] as RailLine[] }
    const offLine = peer('off', '선밖선', undefined, [undefined, 'x1'])
    delete offLine.stations[1].along
    const peers = [input, offLine, peer('copy', '서부순환선', '#111111', ['x1', undefined]), peer('one', '1호선', '#222222', ['x1', undefined]),
      peer('p1', '신분당선', '#333333', ['x1', undefined]), peer('p2', '신분당', '#444444', ['x1', undefined]), peer('ok', '남부선', '#555555', ['x1', undefined])]
    const diagram = schematicLayout(input, data, area, 16, measure, [], peers)
    expect(diagram.stops[0].marks.map(mark => [mark.text, mark.color])).toEqual([['1', LINE_COLORS['seoul-metro-1']?.color ?? diagram.stops[0].marks[0].color], ['신분당선', '#333333'], ['남부선', '#555555']])
  })

  it('keeps output unchanged when no peers are given', () => {
    const input = route(3)
    input.stations[1].interchangeId = 'x1'
    expect(schematicLayout(input, baseline, area, 16, measure).stops[1].marks).toEqual([])
  })
})
