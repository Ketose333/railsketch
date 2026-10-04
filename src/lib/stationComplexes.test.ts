import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BaselineStation, ScenarioStation } from '../types'
import { STATION_COMPLEXES, stationComplexLineIds } from './stationComplexes'
import { transferBadges } from './schematicLayout'

const stations = JSON.parse(readFileSync(new URL('../../public/data/stations.json', import.meta.url), 'utf8')) as BaselineStation[]
const byId = new Map(stations.map(station => [station.id, station]))
const sorted = (values: string[]) => [...values].sort()
const connected = (id: string): ScenarioStation => ({ id: 'virtual-stop', name: '정차역', coordinate: [127, 37], connectsToStationId: id })

describe('official metropolitan transfer station complexes (#92)', () => {
  it('registers 119 reviewed complexes with 263 distinct existing facility IDs', () => {
    expect(STATION_COMPLEXES).toHaveLength(119)
    const ids = STATION_COMPLEXES.flat()
    expect(ids).toHaveLength(263)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(byId.has(id), id).toBe(true)
  })

  it.each(STATION_COMPLEXES.map(ids => [ids[0], ids] as const))('gets the same deduplicated lines from every facility of %s', (_, ids) => {
    const expected = [...new Set(ids.flatMap(id => byId.get(id)!.lineIds))]
    const before = JSON.stringify(stations)
    for (const id of ids) {
      const stop = connected(id)
      expect(sorted(stationComplexLineIds(byId.get(id)!, stations))).toEqual(sorted(expected))
      expect(sorted(transferBadges(stop, { stations, lines: [] }).map(badge => badge.lineId))).toEqual(sorted(expected))
      expect(stop.connectsToStationId).toBe(id)
    }
    expect(JSON.stringify(stations)).toBe(before)
  })

  it.each([
    ['seoul-metro-1-150', ['seoul-metro-1', 'seoul-metro-4', 'arex-airport-railroad', 'korail-gyeongui-seoul-branch', 'gtx-a-north']],
    ['seoul-metro-5-2530', ['seoul-metro-5', 'seoul-metro-6', 'arex-airport-railroad', 'korail-gyeongui-jungang-main']],
    ['seoul-metro-2-208', ['seoul-metro-2', 'seoul-metro-5', 'korail-suin-bundang', 'korail-gyeongui-jungang-main']],
    ['seoul-metro-1-158', ['seoul-metro-1', 'korail-suin-bundang', 'korail-gyeongchun', 'korail-gyeongui-jungang-main']],
    ['seoul-metro-5-2513', ['seoul-metro-5', 'seoul-metro-9', 'arex-airport-railroad', 'gimpo-goldline', 'korail-seohae']],
    ['seoul-metro-8-2821', ['seoul-metro-8', 'korail-suin-bundang']],
    ['seoul-metro-4-431', ['seoul-metro-4', 'seoul-metro-9']],
    ['kr15041334-seoul-metro-8-별내', ['seoul-metro-8', 'korail-gyeongchun']],
  ])('covers major transfers and different facility names at %s', (id, expected) => {
    expect(sorted(stationComplexLineIds(byId.get(id as string)!, stations))).toEqual(sorted(expected as string[]))
  })

  it.each([
    'seoul-metro-2-240', 'kr15041487-korail-gyeongui-seoul-branch-신촌',
    'seoul-metro-5-2523', 'kr15041487-korail-gyeongui-jungang-main-양평',
    'osm-daejeon-metro-1-355173698', 'osm-daejeon-metro-1-3335628556',
    'osm-daejeon-metro-1-355173682', 'osm-daejeon-metro-1-355173714',
    'kr15067652-korail-gyeongbu-수원', 'osm-korail-gyooe-line-12518370669',
  ])('does not merge unrelated names or unverified conventional facilities: %s', id => {
    const station = byId.get(id)!
    expect(station).toBeDefined()
    expect(stationComplexLineIds(station, stations)).toEqual(station.lineIds)
  })

  it('keeps Seoul City Hall separate from Daejeon City Hall', () => {
    expect(sorted(stationComplexLineIds(byId.get('seoul-metro-1-151')!, stations))).toEqual(['seoul-metro-1', 'seoul-metro-2'])
  })

  it.each([
    ['kr15041486-korail-gyeonggang-부발', ['korail-gyeonggang', 'korail-jungbunaeryuk-line']],
    ['kr15067652-korail-chungbuk-line-충주', ['korail-chungbuk-line', 'korail-jungbunaeryuk-line']],
    ['kr15067652-korail-janghang-line-홍성', ['korail-janghang-line', 'korail-seohae-line']],
  ])('preserves verified multiple memberships already stored in one facility: %s', (id, expected) => {
    expect(sorted(stationComplexLineIds(byId.get(id as string)!, stations))).toEqual(sorted(expected as string[]))
  })

  it('uses only loaded explicit IDs, never same-name or coincident impostors', () => {
    const original = byId.get('kr15041300-seoul-metro-1-용산')!
    const impostor = { ...original, id: 'unregistered-coincident-yongsan', lineIds: ['wrong-line'] }
    expect(stationComplexLineIds(original, [original, impostor])).toEqual(original.lineIds)
    expect(stationComplexLineIds(impostor, stations)).toEqual(['wrong-line'])
    const sibling = { ...byId.get('kr15041487-korail-gyeongui-jungang-main-용산')!, lineIds: ['seoul-metro-1', 'seoul-metro-1', 'korail-gyeongui-jungang-main'] }
    expect(stationComplexLineIds(original, [original, sibling])).toEqual(['seoul-metro-1', 'korail-gyeongui-jungang-main'])
  })
})
