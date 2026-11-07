export type Coordinate = [number, number]
export type LineGeometry = { type: 'LineString'; coordinates: Coordinate[] }
export type NetworkStatus = 'operating' | 'construction' | 'approved' | 'basic_plan' | 'network_plan' | 'concept'
export type RailLine = { id: string; name: string; mode: 'urban' | 'regional' | 'conventional' | 'high_speed'; status: NetworkStatus; geometry: LineGeometry | null; geometryQuality: 'surveyed' | 'digitized' | 'schematic' | 'unknown'; trackSegmentIds?: string[]; sourceName: string; sourceUrl: string; sourceDate: string | null; verifiedAt: string; note: string; kind?: 'service' | 'infrastructure'; serviceId?: string; regionId?: string; regionName?: string; number?: string }
export type TrackSegment = { id: string; geometry: LineGeometry; sourceName: string; sourceUrl: string; sourceDate: string; railway: string; osmWayId: string | number }
export type ObstacleGeometry = LineGeometry | { type: 'Polygon'; coordinates: Coordinate[][] } | { type: 'MultiPolygon'; coordinates: Coordinate[][][] }
/** 타일 파일 항목. 출처는 세트 index 의 공통값을 따른다. */
export type Obstacle = { id: string; kind: 'building' | 'waterway'; geometry: ObstacleGeometry }
export type BaselineStation = { id: string; name: string; lineIds: string[]; coordinate: Coordinate | null; sourceName: string; sourceUrl: string; sourceDate: string | null; nameSourceName?: string; nameSourceUrl?: string; nameSourceDate?: string }
export type Coverage = { schemaVersion: 1; regionId: string; label: string; bbox: [number,number,number,number]; referenceBbox?: [number,number,number,number]; radialScope?: { center: Coordinate; radiusMetres: number; earthRadiusMetres: number; centerName: string; centerSourceUrl: string; centerSourceDate: string }; sourceBoundary?: { sourceUrl: string; retrievedAt: string; sourceSha256: string; geometry: { type: 'MultiPolygon'; coordinates: Coordinate[][][] } }; limitations?: string; asOf: string; completeness: 'draft' | 'reviewed'; reviewedSources: unknown[] }
/** 정차역의 선 위 위치(#68): 앵커 구간 번호와 그 구간 샘플 선 위 길이 비율(0~1). */
export type StationAlong = { segment: number; t: number }
/** along 이 있으면 coordinate 는 항상 along 에서 다시 계산한 값이다. along 이 없으면 선 밖 역. */
export type ScenarioStation = { id: string; name: string; coordinate: Coordinate; connectsToStationId?: string; interchangeId?: string; along?: StationAlong }
/** 구간별 직선·2차 곡선·S자(3차) 곡선·참고 polyline. controls/cubicControls/paths는 구간마다 하나만 활성화한다. */
export type RouteAlignment = { anchors: Coordinate[]; controls: (Coordinate | null)[]; cubicControls?: ([Coordinate, Coordinate] | null)[]; paths?: (Coordinate[] | null)[] }
/**
 * 노선 분기(#99, schemaVersion 2). 본선(ScenarioRoute 의 geometry·stations) 또는 배열에서 앞선 분기의 선 위 정차역(fromStationId)에서 갈라지는 트리 구간.
 * 선형 첫 점은 분기역 좌표이고, stations 는 분기역을 빼고 분기역에서 먼 쪽 순서다. 역 ID 는 노선 전체에서 고유하다.
 */
export type RouteBranch = { id: string; name?: string; fromStationId: string; geometry: LineGeometry; stations: ScenarioStation[]; alignment?: RouteAlignment }
export type ScenarioRoute = { id: string; name: string; geometry: LineGeometry; stations: ScenarioStation[]; alignment?: RouteAlignment; branches?: RouteBranch[]; color?: string; /** 최소 곡선 반경(m, #114). 없으면 250m. */ minCurveRadius?: number; generatedFrom?: import('./lib/legacyRouteReference').GeneratedReference; proposalReference?: import('./lib/proposalPlanning').ProposalReference; stationProposalRuns?: import('./lib/proposalPlanning').StationProposalRun[]; costStudy?: import('./lib/proposalCosts').RouteCostStudy }
/** schemaVersion 2 부터 노선 분기(branches)를 담는다. 1 파일은 분기 없는 2로 그대로 읽는다(#99). */
export type Scenario = { schemaVersion: 1 | 2; id: string; name: string; updatedAt: string; dataVersion: string; routes: ScenarioRoute[]; demandStudy?: import('./lib/proposalPlanning').DemandStudy; operationalStudy?: import('./lib/operationsAnalysis').OperationsStudy }
export type Warning = { id: string; type: 'sharp_turn' | 'planar_crossing' | 'insufficient_data'; severity: 'caution' | 'review' | 'unknown'; location: Coordinate | null; message: string; evidence: string }
