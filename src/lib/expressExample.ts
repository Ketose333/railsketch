import type { Coordinate, Scenario, ScenarioRoute } from '../types'
import { routeBasis, snapshotOperations, type Evidence, type OperationProfile, type OperationsStudy } from './operationsAnalysis'
import { parseScenario } from './scenario'

/** Comparisons use deliberately synthetic geometry and operation inputs, never observed demand. */
export function createExpressExample(dataVersion: string): Scenario {
  const routeId = crypto.randomUUID(), coordinates: Coordinate[] = Array.from({ length: 6 }, (_, index) => [126.86 + index * .02, 37.56])
  const names = ['가람', '들꽃', '숲길', '한빛', '마루', '바다']
  const route: ScenarioRoute = {
    id: routeId, name: '합성 예제선', color: '#004A85', geometry: { type: 'LineString', coordinates },
    stations: coordinates.map((coordinate, index) => ({ id: `${routeId}:${index}`, name: names[index], coordinate: [...coordinate], along: { segment: Math.min(index, 4), t: index === 5 ? 1 : 0 } })),
  }
  const evidence: Evidence = { sourceName: 'RailSketch 급행 비교 합성 예제', sourceUrl: null, baseYear: 2026, note: '좌표·역명·주행시간·배차·정원은 비교 체험용 합성 입력입니다. 실제 운행·사업 계획·수요를 나타내지 않습니다. 추월·선로 용량·차량 운용은 검증하지 않습니다.' }
  const profile: OperationProfile = {
    routeId, basis: routeBasis(route), headwaySeconds: 360, dwellSeconds: 90, turnaroundStartSeconds: 120, turnaroundEndSeconds: 120,
    capacityPerTrain: 600, serviceStartMinutes: 360, serviceEndMinutes: 1440,
    segments: route.stations.slice(1).map((station, index) => ({ fromStationId: route.stations[index].id, toStationId: station.id, forwardSeconds: 240, reverseSeconds: 240 })),
    evidence: structuredClone(evidence),
  }
  const study: OperationsStudy = {
    schemaVersion: 1,
    conditions: { serviceDate: '2026-11-02', periodStartMinutes: 420, periodEndMinutes: 480, accessMinutes: 0, egressMinutes: 0, transferWalkMinutes: 2, evidence },
    profiles: [profile], snapshots: [],
    journeys: [
      { id: 'long-distance', label: '장거리 이동', origin: { routeId, stationId: route.stations[0].id }, destination: { routeId, stationId: route.stations[5].id } },
      { id: 'skipped-station', label: '급행 통과역에서 출발', origin: { routeId, stationId: route.stations[1].id }, destination: { routeId, stationId: route.stations[5].id } },
      { id: 'reverse-direction', label: '반대 방향 장거리 이동', origin: { routeId, stationId: route.stations[5].id }, destination: { routeId, stationId: route.stations[0].id } },
    ],
  }
  const scenario: Scenario = { schemaVersion: 1, id: crypto.randomUUID(), name: '급행을 만들면 누구에게 유리할까요? 합성 예제', updatedAt: new Date().toISOString(), dataVersion, routes: [route] }
  const baseline = snapshotOperations(scenario, study, '기준안')
  const local = { ...structuredClone(profile), headwaySeconds: 720 }
  const express: OperationProfile = { ...structuredClone(profile), serviceId: 'express', serviceName: '급행', serviceKind: 'express', stopStationIds: [route.stations[0].id, route.stations[5].id], headwaySeconds: 720 }
  return parseScenario({ ...scenario, operationalStudy: { ...study, profiles: [local, express], snapshots: [baseline] } })
}
