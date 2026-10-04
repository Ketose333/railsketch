import type { RoutingNetwork } from './railRouting'
import type { Baseline } from './baseline'
import type { Coordinate } from '../types'
const evidence = { sourceName: 'verified fixture', sourceUrl: 'https://example.com/source', sourceDate: '2026-10-03' }
export function routingFixture() {
  const coords: Coordinate[] = [[127, 37], [127.01, 37], [127.02, 37], [127.03, 37], [128, 38]]
  const stations = ['a', 'b', 'c', 'd', 'x'].map((id, i) => ({ id, name: i === 4 ? 'B' : id.toUpperCase(), coordinate: coords[i], lineIds: ['line'], ...evidence }))
  const tracks = [0, 1, 2].map(i => ({ id: `t${i}`, geometry: { type: 'LineString' as const, coordinates: [coords[i], coords[i + 1]] }, railway: 'rail', osmWayId: i + 1, ...evidence }))
  const baseline: Baseline = { coverage: { schemaVersion: 1, regionId: 'fixture', label: 'fixture', bbox: [126, 36, 129, 39], asOf: '2026-10-03', completeness: 'draft', reviewedSources: [] }, lines: [{ id: 'line', name: '지역 정식 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', verifiedAt: '2026-10-03', note: '', ...evidence }], stations, tracks, error: null }
  const network: RoutingNetwork = { schemaVersion: 1, dataVersion: '2026-10-03', completeness: 'draft', services: [{ id: 'service', name: '계통', lineIds: ['line'] }], patterns: [{ id: 'p', serviceId: 'service', stationIds: ['a', 'b', 'c'], stopRefs: ['a', 'b', 'c'].map((stationId, i) => ({ stationId, nodeId: i + 1, role: 'stop' })), ...evidence }, { id: 'q', serviceId: 'service', stationIds: ['c', 'd'], stopRefs: ['c', 'd'].map((stationId, i) => ({ stationId, nodeId: i + 3, role: 'stop' })), ...evidence }], rideEdges: [0, 1, 2].map(i => ({ id: `e${i}`, patternId: i === 2 ? 'q' : 'p', fromStationId: stations[i].id, toStationId: stations[i + 1].id, bidirectional: true, trackPath: [{ trackSegmentId: `t${i}`, direction: 'forward', fromIndex: 0, toIndex: 1, fromNodeId: i + 1, toNodeId: i + 2 }], geometry: tracks[i].geometry, ...evidence })), transfers: [{ id: 'tr', fromStationId: 'c', toStationId: 'c', bidirectional: true, ...evidence }], continuations: [], coverage: { supportedStationIds: ['a', 'b', 'c', 'd'], unsupportedStationIds: ['x'] } }
  return { baseline, network }
}
