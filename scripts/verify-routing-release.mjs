/** Static routing validation shared by release checks and isolated corruption tests. */
export function verifyRoutingRelease(data, lines, stations, tracks, coverage) {
  const fail = () => { throw Error('자동 생성 운행 연결 자료가 잘못되었습니다.') }
  const evidence = r => r && typeof r.sourceName === 'string' && r.sourceName.length && /^https?:\/\//.test(r.sourceUrl ?? '') && (r.sourceDate === null || typeof r.sourceDate === 'string')
  const unique = rows => { if (!Array.isArray(rows)) fail(); const map = new Map(); for (const r of rows) { if (!r || typeof r.id !== 'string' || !r.id.length || r.id.length > 128 || map.has(r.id)) fail(); map.set(r.id, r) } return map }
  if (!data || data.schemaVersion !== 1 || data.dataVersion !== coverage.asOf || !['draft', 'reviewed'].includes(data.completeness)) fail()
  const lineMap = unique(lines), stationMap = unique(stations), trackMap = unique(tracks), services = unique(data.services), patterns = unique(data.patterns)
  unique(data.rideEdges); unique(data.transfers)
  if (!Array.isArray(data.continuations) || data.rideEdges.length + data.transfers.length + data.continuations.length > 30_000) fail()
  for (const s of services.values()) if (!Array.isArray(s.lineIds) || !s.lineIds.length || !s.lineIds.every(id => lineMap.get(id)?.status === 'operating')) fail()
  for (const p of patterns.values()) if (!evidence(p) || !services.has(p.serviceId) || !Array.isArray(p.stationIds) || p.stationIds.length < 2 || new Set(p.stationIds).size !== p.stationIds.length || !p.stationIds.every(id => stationMap.get(id)?.coordinate) || !Array.isArray(p.stopRefs) || p.stopRefs.length !== p.stationIds.length || !p.stopRefs.every((r,i) => r.stationId === p.stationIds[i] && Number.isSafeInteger(r.nodeId) && r.nodeId > 0 && ['stop','stop_position','stop_entry_only','stop_exit_only'].includes(r.role))) fail()
  for (const e of data.rideEdges) {
    const p = patterns.get(e.patternId)
    if (!p || !evidence(e) || typeof e.bidirectional !== 'boolean' || !p.stationIds.some((id, i) => id === e.fromStationId && p.stationIds[i + 1] === e.toStationId) || !Array.isArray(e.trackPath) || !e.trackPath.length || e.geometry?.type !== 'LineString') fail()
    const fromIndex = p.stationIds.indexOf(e.fromStationId), toIndex = p.stationIds.indexOf(e.toStationId)
    if (e.trackPath[0]?.fromNodeId !== p.stopRefs[fromIndex]?.nodeId || e.trackPath.at(-1)?.toNodeId !== p.stopRefs[toIndex]?.nodeId) fail()
    const expected = []; let previousNode = null
    for (const t of e.trackPath) {
      if (!Number.isSafeInteger(t.fromNodeId) || !Number.isSafeInteger(t.toNodeId) || t.fromNodeId <= 0 || t.toNodeId <= 0 || previousNode !== null && previousNode !== t.fromNodeId) fail()
      previousNode = t.toNodeId
      const coordinates = trackMap.get(t.trackSegmentId)?.geometry?.coordinates
      if (!coordinates || !Number.isInteger(t.fromIndex) || !Number.isInteger(t.toIndex) || t.fromIndex < 0 || t.toIndex < 0 || t.fromIndex >= coordinates.length || t.toIndex >= coordinates.length || t.fromIndex === t.toIndex || !['forward', 'reverse'].includes(t.direction) || (t.direction === 'forward') !== (t.toIndex > t.fromIndex)) fail()
      const path = t.direction === 'forward' ? coordinates.slice(t.fromIndex, t.toIndex + 1) : coordinates.slice(t.toIndex, t.fromIndex + 1).reverse()
      if (expected.length && JSON.stringify(expected.at(-1)) !== JSON.stringify(path[0])) fail()
      expected.push(...path.slice(expected.length ? 1 : 0))
    }
    if (expected.length < 2 || expected.length > 20_000 || JSON.stringify(expected) !== JSON.stringify(e.geometry.coordinates)) fail()
  }
  for (const t of data.transfers) if (!evidence(t) || typeof t.bidirectional !== 'boolean' || !stationMap.has(t.fromStationId) || !stationMap.has(t.toStationId)) fail()
  for (const c of data.continuations) if (!evidence(c) || !patterns.get(c.fromPatternId)?.stationIds.includes(c.stationId) || !patterns.get(c.toPatternId)?.stationIds.includes(c.stationId)) fail()
  const support = data.coverage?.supportedStationIds, missing = data.coverage?.unsupportedStationIds
  if (!Array.isArray(support) || !Array.isArray(missing) || new Set(support).size !== support.length || new Set(missing).size !== missing.length || support.length + missing.length !== stations.length || support.some(id => !stationMap.has(id) || missing.includes(id)) || missing.some(id => !stationMap.has(id)) || [...patterns.values()].some(p => p.stationIds.some(id => !support.includes(id)))) fail()
  return { supportedStations: support.length, unsupportedStations: missing.length, patterns: patterns.size, rideEdges: data.rideEdges.length, transfers: data.transfers.length }
}
