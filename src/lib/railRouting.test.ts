import { describe, expect, it } from 'vitest'
import { appendJourney, minimumTransferJourney, parseGeneratedReference, parseRoutingNetwork, RAIL_LIMITS, RAIL_MESSAGES } from './railRouting'
import { blankScenario, parseScenario } from './scenario'
import { pushHistory, undoHistory } from './history'

import { routingFixture } from './railRouting.fixture'
const evidence = { sourceName: 'verified fixture', sourceUrl: 'https://example.com/source', sourceDate: '2026-10-03' }
const signal = () => new AbortController().signal
describe('verified rail routing', () => {
  it('validates references and exact ordered physical geometry', () => {
    const { baseline, network } = routingFixture()
    expect(parseRoutingNetwork(network, baseline)).toBe(network)
    network.rideEdges[0].geometry.coordinates = [[127, 37], [127.005, 37.01], [127.01, 37]]
    expect(() => parseRoutingNetwork(network, baseline)).toThrow(RAIL_MESSAGES.insufficient)
  })
  it('requires each ride edge to begin and end at its referenced stop nodes', () => {
    const fromMismatch = routingFixture()
    fromMismatch.network.rideEdges[0].trackPath[0].fromNodeId = 99
    expect(() => parseRoutingNetwork(fromMismatch.network, fromMismatch.baseline)).toThrow(RAIL_MESSAGES.insufficient)
    const toMismatch = routingFixture()
    toMismatch.network.rideEdges[0].trackPath.at(-1)!.toNodeId = 99
    expect(() => parseRoutingNetwork(toMismatch.network, toMismatch.baseline)).toThrow(RAIL_MESSAGES.insufficient)
  })
  it('keeps a new-track to existing-track ride on one pattern at zero transfers', async () => {
    const { network } = routingFixture()
    const result = await minimumTransferJourney(network, 'a', 'c', signal())
    expect(result.transferCount).toBe(0)
    expect(result.legs).toEqual([{ kind: 'ride', patternId: 'p', edgeIds: ['e0', 'e1'], reversed: [false, false] }])
  })
  it('does not treat shared service color/name as continuation', async () => {
    const { network } = routingFixture()
    expect((await minimumTransferJourney(network, 'a', 'd', signal())).transferCount).toBe(1)
    network.transfers = []
    await expect(minimumTransferJourney(network, 'a', 'd', signal())).rejects.toThrow(RAIL_MESSAGES.disconnected)
    network.continuations = [{ fromPatternId: 'p', toPatternId: 'q', stationId: 'c', ...evidence }]
    expect((await minimumTransferJourney(network, 'a', 'd', signal())).transferCount).toBe(0)
  })
  it('minimizes transfers before distance and reconstructs reverse geometry', async () => {
    const { network, baseline } = routingFixture()
    network.patterns.push({ id: 'long', serviceId: 'service', stationIds: ['a', 'd'], stopRefs: [{ stationId: 'a', nodeId: 1, role: 'stop' }, { stationId: 'd', nodeId: 4, role: 'stop' }], ...evidence })
    network.rideEdges.push({ ...network.rideEdges[0], id: 'long-edge', patternId: 'long', toStationId: 'd', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38], [127.03, 37]] } })
    const result = await minimumTransferJourney(network, 'a', 'd', signal())
    expect(result.transferCount).toBe(0); expect(result.legs[0]).toMatchObject({ patternId: 'long' })
    const reverse = await minimumTransferJourney(network, 'c', 'a', signal())
    const next = appendJourney(blankScenario(network.dataVersion), reverse, network, baseline)
    expect(next.routes[1].geometry.coordinates).toEqual([[127.02, 37], [127.01, 37], [127, 37]])
    expect(parseScenario(next)).toEqual(next)
  })
  it('distinguishes unsupported, disconnected, same endpoint, limits and cancellation', async () => {
    const { network } = routingFixture()
    await expect(minimumTransferJourney(network, 'a', 'x', signal())).rejects.toThrow(RAIL_MESSAGES.insufficient)
    await expect(minimumTransferJourney(network, 'a', 'a', signal())).rejects.toThrow(RAIL_MESSAGES.same)
    await expect(minimumTransferJourney(network, 'a', 'd', signal(), { ...RAIL_LIMITS, maxExpansions: 1 })).rejects.toThrow(RAIL_MESSAGES.limit)
    const controller = new AbortController(); controller.abort()
    await expect(minimumTransferJourney(network, 'a', 'c', controller.signal)).rejects.toThrow(RAIL_MESSAGES.cancelled)
  })
  it('preserves stop entry/exit roles when boarding and alighting', async () => {
    const { network } = routingFixture()
    network.patterns[0].stopRefs[0].role = 'stop_exit_only'
    await expect(minimumTransferJourney(network, 'a', 'c', signal())).rejects.toThrow(RAIL_MESSAGES.disconnected)
    network.patterns[0].stopRefs[0].role = 'stop'
    network.patterns[0].stopRefs[2].role = 'stop_entry_only'
    await expect(minimumTransferJourney(network, 'a', 'c', signal())).rejects.toThrow(RAIL_MESSAGES.disconnected)
  })
  it('fails closed for repeated-station patterns rather than borrowing another occurrence role', async () => {
    const { network, baseline } = routingFixture()
    network.patterns[0].stationIds = ['a', 'b', 'a', 'c']
    network.patterns[0].stopRefs = [{ stationId: 'a', nodeId: 1, role: 'stop_exit_only' }, { stationId: 'b', nodeId: 2, role: 'stop' }, { stationId: 'a', nodeId: 1, role: 'stop_entry_only' }, { stationId: 'c', nodeId: 3, role: 'stop' }]
    expect(() => parseRoutingNetwork(network, baseline)).toThrow(RAIL_MESSAGES.insufficient)
    await expect(minimumTransferJourney(network, 'a', 'b', signal())).rejects.toThrow(RAIL_MESSAGES.insufficient)
    await expect(minimumTransferJourney(network, 'b', 'a', signal())).rejects.toThrow(RAIL_MESSAGES.insufficient)
  })
  it('adds separate ride legs with no walking connector in one undo and schema 1 roundtrip', async () => {
    const { network, baseline } = routingFixture(), original = blankScenario(network.dataVersion)
    const result = await minimumTransferJourney(network, 'a', 'd', signal())
    const next = appendJourney(original, result, network, baseline)
    expect(next.routes).toHaveLength(3)
    expect(next.routes.slice(1).map(r => r.generatedFrom?.legIndex)).toEqual([0, 2])
    expect(next.routes[1].geometry.coordinates.at(-1)).toEqual([127.02, 37])
    expect(next.routes[2].geometry.coordinates[0]).toEqual([127.02, 37])
    expect(undoHistory(pushHistory({ past: [], current: original, future: [] }, next)).current).toBe(original)
    expect(parseScenario(JSON.parse(JSON.stringify(next)))).toEqual(next)
  })
  it('rejects provenance count/id/payload corruption without looking up current baseline', async () => {
    const { network, baseline } = routingFixture(), result = await minimumTransferJourney(network, 'a', 'c', signal())
    const reference = appendJourney(blankScenario(network.dataVersion), result, network, baseline).routes[1].generatedFrom!
    expect(parseGeneratedReference(reference)).toEqual(reference)
    expect(() => parseGeneratedReference({ ...reference, transferCount: -1 })).toThrow()
    expect(() => parseGeneratedReference({ ...reference, legs: [{ kind: 'ride', patternId: 'p', edgeIds: ['e'], reversed: [] }] })).toThrow()
  })
})
