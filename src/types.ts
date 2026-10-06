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
/** 정차역의 선 위 위치: 앵커 구간 번호와 그 구간 샘플 선 위 길이 비율(0~1). */
export type StationAlong = { segment: number; t: number }
/** along 이 있으면 coordinate 는 항상 along 에서 다시 계산한 값이다. along 이 없으면 선 밖 역. */
export type Warning = { id: string; type: 'sharp_turn' | 'planar_crossing' | 'insufficient_data'; severity: 'caution' | 'review' | 'unknown'; location: Coordinate | null; message: string; evidence: string }
