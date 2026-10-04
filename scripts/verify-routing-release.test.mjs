import { describe, expect, it } from 'vitest'
import { verifyRoutingRelease } from './verify-routing-release.mjs'

const proof = { sourceName: 'fixture', sourceUrl: 'https://example.org/source', sourceDate: null }
function fixture() {
  const coordinates = [[127, 37], [127.01, 37.01]]
  return {
    data: {
      schemaVersion: 1, dataVersion: 'fixture', completeness: 'draft',
      services: [{ id: 'service', name: 'service', lineIds: ['line'] }],
      patterns: [{ id: 'pattern', serviceId: 'service', stationIds: ['a', 'b'], stopRefs: [{ stationId: 'a', nodeId: 1, role: 'stop' }, { stationId: 'b', nodeId: 2, role: 'stop' }], ...proof }],
      rideEdges: [{ id: 'edge', patternId: 'pattern', fromStationId: 'a', toStationId: 'b', bidirectional: false, geometry: { type: 'LineString', coordinates }, trackPath: [{ trackSegmentId: 'track', direction: 'forward', fromIndex: 0, toIndex: 1, fromNodeId: 1, toNodeId: 2 }], ...proof }],
      transfers: [], continuations: [], coverage: { supportedStationIds: ['a', 'b'], unsupportedStationIds: [] },
    },
    lines: [{ id: 'line', status: 'operating' }],
    stations: [{ id: 'a', coordinate: coordinates[0] }, { id: 'b', coordinate: coordinates[1] }],
    tracks: [{ id: 'track', geometry: { coordinates } }],
    coverage: { asOf: 'fixture' },
  }
}

describe('routing release validation', () => {
  it('rejects a physical track whose endpoint does not match the route stop node', () => {
    const value = fixture()
    expect(() => verifyRoutingRelease(value.data, value.lines, value.stations, value.tracks, value.coverage)).not.toThrow()
    value.data.rideEdges[0].trackPath[0].fromNodeId = 99
    expect(() => verifyRoutingRelease(value.data, value.lines, value.stations, value.tracks, value.coverage)).toThrow('잘못되었습니다')
    const endMismatch = fixture()
    endMismatch.data.rideEdges[0].trackPath.at(-1).toNodeId = 99
    expect(() => verifyRoutingRelease(endMismatch.data, endMismatch.lines, endMismatch.stations, endMismatch.tracks, endMismatch.coverage)).toThrow('잘못되었습니다')
  })
})
