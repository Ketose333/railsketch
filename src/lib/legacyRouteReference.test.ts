import { describe, expect, it } from 'vitest'
import { parseGeneratedReference, type GeneratedReference } from './legacyRouteReference'
import { parseScenario } from './scenario'

const reference = (): GeneratedReference => ({
  kind: 'minimum-transfer-reference', dataVersion: '2026-10-03', startStationId: 'retired-start', endStationId: 'retired-end', transferCount: 1, journeyId: 'saved-journey', legIndex: 2,
  legs: [{ kind: 'ride', patternId: 'old-pattern', edgeIds: ['edge-a', 'edge-b'], reversed: [false, true] }, { kind: 'transfer', transferId: 'old-transfer' }, { kind: 'ride', patternId: 'old-pattern-2', edgeIds: ['edge-c'], reversed: [true] }],
})

describe('historical generated route references', () => {
  it('preserves saved references without requiring current network IDs and clones nested arrays', () => {
    const saved = reference(), parsed = parseGeneratedReference(saved)
    expect(parsed).toEqual(saved)
    if (parsed.legs[0].kind !== 'ride') throw Error('ride expected')
    parsed.legs[0].edgeIds[0] = 'changed'
    expect(saved.legs[0]).toMatchObject({ edgeIds: ['edge-a', 'edge-b'] })
  })

  it.each([
    { transferCount: -1 }, { transferCount: 51 }, { journeyId: '' }, { startStationId: 'x'.repeat(129) },
    { legIndex: 1 }, { legIndex: 3 }, { legs: [] },
    { legs: [{ kind: 'ride', patternId: 'p', edgeIds: ['e'], reversed: [] }] },
    { legs: [{ kind: 'ride', patternId: 'p', edgeIds: ['e'], reversed: [1] }] },
    { legs: [{ kind: 'transfer', transferId: '' }] },
  ])('rejects corrupted reference metadata %j', corruption => {
    expect(() => parseGeneratedReference({ ...reference(), ...corruption })).toThrow('자동 생성 참고안 정보')
  })

  it('reads, writes and reads a schema 1 file retaining legacy metadata and exact route geometry', () => {
    const file = {
      schemaVersion: 1, id: 'saved', name: '기존 저장안', updatedAt: '2026-10-03T00:00:00.000Z', dataVersion: '2026-10-03',
      routes: [{ id: 'route', name: '기존 참고안', geometry: { type: 'LineString', coordinates: [[127, 37], [127.02, 37]] }, stations: [], generatedFrom: reference() }],
    }
    const loaded = parseScenario(JSON.parse(JSON.stringify(file)))
    const reloaded = parseScenario(JSON.parse(JSON.stringify(loaded)))
    expect(reloaded).toEqual({ ...file, schemaVersion: 2 })
    expect(reloaded.routes[0].generatedFrom).toEqual(reference())
  })

  it('rejects corrupted legacy metadata through the saved-file importer', () => {
    const file = {
      schemaVersion: 1, id: 'saved', name: '기존 저장안', updatedAt: '2026-10-03T00:00:00.000Z', dataVersion: '2026-10-03',
      routes: [{ id: 'route', name: '기존 참고안', geometry: { type: 'LineString', coordinates: [[127, 37], [127.02, 37]] }, stations: [], generatedFrom: { ...reference(), transferCount: -1 } }],
    }
    expect(() => parseScenario(file)).toThrow('자동 생성 참고안 정보')
  })
})
