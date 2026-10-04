import { describe, expect, it } from 'vitest'
import { findMinTransferRoute, validateRoutingNetwork, type RideEdge, type RoutingNetwork, type RoutingPattern } from './routing'

const src = { sourceName: '검증 자료', sourceUrl: 'https://example.org/source', sourceDate: '2026-10-01' }
const pattern = (id: string, serviceId: string, stopStationIds: string[], lineIds = [serviceId]): RoutingPattern => ({ id, serviceId, lineIds, stopStationIds, ...src })
/** 역 ID 의 마지막 숫자를 경도로 쓰는 일직선 좌표. 정차 순서마다 edge 하나. */
const ride = (item: RoutingPattern, lengths: number[] = [], tracks: string[][] = []): RideEdge[] => item.stopStationIds.slice(1).map((to, index) => ({
  id: `${item.id}-${index}`, patternId: item.id, fromStationId: item.stopStationIds[index], toStationId: to,
  trackSegmentIds: tracks[index] ?? [`t-${item.id}-${index}`], lengthM: lengths[index] ?? 1000,
  geometry: { type: 'LineString', coordinates: [[127 + index * .01, 37.5], [127 + (index + 1) * .01, 37.5]] },
}))
function network(patterns: RoutingPattern[], extra: Partial<RoutingNetwork> = {}, lengths: Record<string, number[]> = {}): RoutingNetwork {
  const stations = [...new Set(patterns.flatMap(item => item.stopStationIds))]
  const services = [...new Set(patterns.map(item => item.serviceId))].map(id => ({ id, name: id, lineIds: [id] }))
  return { schemaVersion: 1, dataVersion: 'test-1', services, patterns, rideEdges: patterns.flatMap(item => ride(item, lengths[item.id])), transfers: [], continuations: [], supportedStationIds: stations, unsupportedStations: [], sources: [src], ...extra }
}

// GTX-A 북부와 남부는 같은 serviceId(gtx-a)지만 운행이 이어지지 않는다.
const gtxNorth = pattern('gtx-a-north-down', 'gtx-a', ['unjeong', 'kintex', 'daegok', 'yeonsinnae', 'seoul-gtx'], ['gtx-a-north'])
const gtxSouth = pattern('gtx-a-south-down', 'gtx-a', ['suseo-gtx', 'seongnam', 'guseong', 'dongtan'], ['gtx-a-suseo-dongtan'])

describe('findMinTransferRoute', () => {
  it('does not connect GTX-A north and south through a shared serviceId or colour', () => {
    expect(findMinTransferRoute(network([gtxNorth, gtxSouth]), 'unjeong', 'dongtan')).toEqual({ status: 'disconnected' })
  })

  it('rides a single pattern without counting the initial boarding as a transfer', () => {
    const result = findMinTransferRoute(network([gtxNorth]), 'unjeong', 'seoul-gtx')
    expect(result).toMatchObject({ status: 'found', transfers: 0, lengthM: 4000, edgeCount: 4 })
    if (result.status !== 'found') throw Error()
    expect(result.legs).toHaveLength(1)
    expect(result.legs[0]).toMatchObject({ patternId: 'gtx-a-north-down', entry: { kind: 'start' }, stationIds: ['unjeong', 'kintex', 'daegok', 'yeonsinnae', 'seoul-gtx'] })
    expect(result.legs[0].geometry.coordinates).toHaveLength(5)
  })

  it('crosses GTX-A halves only through explicit evidence, counting each change as a transfer', () => {
    const link = pattern('metro-1', 'metro-1', ['seoul-metro', 'mid', 'suseo-metro'])
    const data = network([gtxNorth, link, gtxSouth], {
      transfers: [
        { id: 'x-seoul', fromStationId: 'seoul-gtx', toStationId: 'seoul-metro', ...src },
        { id: 'x-suseo', fromStationId: 'suseo-metro', toStationId: 'suseo-gtx', ...src },
      ],
    })
    const result = findMinTransferRoute(data, 'unjeong', 'dongtan')
    expect(result).toMatchObject({ status: 'found', transfers: 2, dataVersion: 'test-1' })
    if (result.status !== 'found') throw Error()
    expect(result.legs.map(leg => [leg.patternId, leg.entry])).toEqual([
      ['gtx-a-north-down', { kind: 'start' }],
      ['metro-1', { kind: 'transfer', fromStationId: 'seoul-gtx', transferId: 'x-seoul' }],
      ['gtx-a-south-down', { kind: 'transfer', fromStationId: 'suseo-metro', transferId: 'x-suseo' }],
    ])
    // 도보 환승은 탑승 선형에 넣지 않는다: 각 구간 선형은 그 pattern 의 edge 만 잇는다.
    expect(result.legs[1].stationIds).toEqual(['seoul-metro', 'mid', 'suseo-metro'])
    expect(result.legs[1].edgeIds).toEqual(['metro-1-0', 'metro-1-1'])
  })

  it('never treats a same-named station with a different id as a transfer', () => {
    const a = pattern('a', 'a', ['a1', 'hub-a'])
    const b = pattern('b', 'b', ['hub-b', 'b1'])
    expect(findMinTransferRoute(network([a, b]), 'a1', 'b1')).toEqual({ status: 'disconnected' })
  })

  it('changes patterns at one station id as a transfer without separate evidence', () => {
    const result = findMinTransferRoute(network([pattern('a', 'a', ['a1', 'hub']), pattern('b', 'b', ['hub', 'b1'])]), 'a1', 'b1')
    expect(result).toMatchObject({ status: 'found', transfers: 1 })
    if (result.status === 'found') expect(result.legs[1].entry).toEqual({ kind: 'transfer', fromStationId: 'hub' })
  })

  it('keeps one pattern across new and existing facilities with zero transfers', () => {
    const through = pattern('through', 'svc', ['new1', 'junction', 'old1'])
    const data = network([through])
    data.rideEdges = ride(through, [500, 700], [['new-track'], ['existing-track-1', 'existing-track-2']])
    const result = findMinTransferRoute(data, 'new1', 'old1')
    expect(result).toMatchObject({ status: 'found', transfers: 0, lengthM: 1200, edgeCount: 2 })
  })

  it('switches patterns without a transfer only through an explicit continuation', () => {
    const a = pattern('a', 'a', ['a1', 'hub'])
    const b = pattern('b', 'b', ['hub', 'b1'])
    const result = findMinTransferRoute(network([a, b], { continuations: [{ id: 'c1', stationId: 'hub', fromPatternId: 'a', toPatternId: 'b', ...src }] }), 'a1', 'b1')
    expect(result).toMatchObject({ status: 'found', transfers: 0 })
    if (result.status === 'found') expect(result.legs.map(leg => leg.entry)).toEqual([{ kind: 'start' }, { kind: 'continuation', continuationId: 'c1' }])
    // 방향 있는 근거: 반대 방향 전환에는 쓰지 않는다.
    const back = findMinTransferRoute(network([pattern('b2', 'b', ['b1', 'hub']), pattern('a2', 'a', ['hub', 'a1'])], { continuations: [{ id: 'c1', stationId: 'hub', fromPatternId: 'a2', toPatternId: 'b2', ...src }] }), 'b1', 'a1')
    expect(back).toMatchObject({ status: 'found', transfers: 1 })
  })

  it('prefers fewer transfers over shorter track, then shorter track, then fewer edges', () => {
    const long = pattern('long', 'long', ['o', 'x1', 'd'])
    const shortA = pattern('sa', 'sa', ['o', 'h'])
    const shortB = pattern('sb', 'sb', ['h', 'd'])
    const result = findMinTransferRoute(network([long, shortA, shortB], {}, { long: [5000, 5000], sa: [100], sb: [100] }), 'o', 'd')
    expect(result).toMatchObject({ status: 'found', transfers: 0, lengthM: 10000 })
    const fast = pattern('fast', 'fast', ['o', 'd'])
    const slow = pattern('slow', 'slow', ['o', 'y1', 'y2', 'd'])
    expect(findMinTransferRoute(network([slow, fast], {}, { fast: [3000], slow: [900, 900, 900] }), 'o', 'd')).toMatchObject({ lengthM: 2700, edgeCount: 3 })
    expect(findMinTransferRoute(network([slow, fast], {}, { fast: [2700], slow: [900, 900, 900] }), 'o', 'd')).toMatchObject({ lengthM: 2700, edgeCount: 1 })
  })

  it('distinguishes unsupported stations, insufficient data, limits, cancellation and same-station requests', () => {
    const data = network([gtxNorth], { unsupportedStations: [{ stationId: 'changneung', reason: '개통 전 역' }] })
    expect(findMinTransferRoute(data, 'unjeong', 'changneung')).toEqual({ status: 'unsupported', stationIds: ['changneung'], reasons: ['개통 전 역'] })
    expect(findMinTransferRoute(data, 'nowhere', 'unjeong')).toMatchObject({ status: 'unsupported', stationIds: ['nowhere'] })
    expect(findMinTransferRoute(data, 'unjeong', 'unjeong')).toEqual({ status: 'same_station' })
    const broken = network([gtxNorth], { continuations: [{ id: 'c', stationId: 'kintex', fromPatternId: 'gtx-a-north-down', toPatternId: 'missing', ...src }] })
    expect(findMinTransferRoute(broken, 'unjeong', 'kintex')).toMatchObject({ status: 'insufficient' })
    expect(findMinTransferRoute(data, 'unjeong', 'seoul-gtx', { maxExpansions: 2 })).toEqual({ status: 'limit', expanded: 2 })
    const controller = new AbortController()
    controller.abort()
    expect(findMinTransferRoute(data, 'unjeong', 'seoul-gtx', { signal: controller.signal })).toEqual({ status: 'cancelled' })
  })

  it('reports a supported station without any verified pattern as insufficient data', () => {
    const data = network([gtxNorth])
    data.supportedStationIds.push('orphan')
    expect(findMinTransferRoute(data, 'unjeong', 'orphan')).toMatchObject({ status: 'insufficient' })
  })
})

describe('validateRoutingNetwork', () => {
  it('accepts a consistent network', () => {
    expect(validateRoutingNetwork(network([gtxNorth, gtxSouth]))).toEqual([])
  })

  it('rejects edges outside the stop order, missing edges and unsourced evidence', () => {
    const data = network([gtxNorth, gtxSouth])
    data.rideEdges = data.rideEdges.filter(edge => edge.id !== 'gtx-a-north-down-3')
    data.rideEdges.push({ ...data.rideEdges[0], id: 'bridge', patternId: 'gtx-a-north-down', fromStationId: 'seoul-gtx', toStationId: 'suseo-gtx' })
    data.transfers.push({ id: 'x', fromStationId: 'seoul-gtx', toStationId: 'suseo-gtx', sourceName: '', sourceUrl: 'https://example.org', sourceDate: null })
    const errors = validateRoutingNetwork(data)
    expect(errors.some(error => error.includes('bridge'))).toBe(true)
    expect(errors.some(error => error.includes('yeonsinnae→seoul-gtx'))).toBe(true)
    expect(errors.some(error => error.includes('x: transfer 출처'))).toBe(true)
  })

  it('rejects unknown schema versions and stations listed as both supported and unsupported', () => {
    expect(validateRoutingNetwork({ ...network([gtxNorth]), schemaVersion: 2 })).toContain('schemaVersion 은 1 이어야 합니다.')
    expect(validateRoutingNetwork(network([gtxNorth], { unsupportedStations: [{ stationId: 'kintex', reason: 'x' }] })).join()).toContain('지원역과 미지원역')
  })
})
