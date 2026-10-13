import { appendAnchor, isCoordinate, prependAnchor, routeAlignment, routeSegments, syncRouteStations } from './alignment'
import { planarDistance, projectToSegments } from './stationAlong'
import type { Coordinate, ScenarioRoute, ScenarioStation } from '../types'

/** 역 추가 도구가 선에 붙이는 화면 거리(px). */
export const STATION_SNAP_PIXELS = 24
/**
 * 선 위 점이 클릭 지점에서 화면 STATION_SNAP_PIXELS 안인지 판정한다. 판정할 수 없으면 null.
 * 지도를 기울여도 화면 좌표로 재므로 방향에 따라 기준이 달라지지 않는다.
 */
export type NearTest = (coordinate: Coordinate) => boolean | null
export const UNMEASURABLE_MESSAGE = '이 위치에서는 선과의 거리를 잴 수 없습니다. 지도를 조금 움직인 뒤 다시 클릭해 주세요.'
type ScreenPoint = { x: number; y: number }
/** 지도 project(경위도를 화면 픽셀로)로 NearTest 를 만든다. project 가 예외를 내거나 유한하지 않은 값을 주면 null. */
export function screenNearTest(project: (coordinate: Coordinate) => ScreenPoint, click: ScreenPoint, pixels = STATION_SNAP_PIXELS): NearTest {
  return coordinate => {
    try {
      const point = project(coordinate)
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(click.x) || !Number.isFinite(click.y)) return null
      if (!Number.isFinite(pixels) || pixels < 0) return null
      return Math.hypot(point.x - click.x, point.y - click.y) <= pixels
    } catch { return null }
  }
}
export const MAX_ROUTE_STATIONS = 500

/**
 * anchor: 가까운 앵커에 정확히 붙임 / snapped: 선 위 가까운 점에 붙임 / extended-start·extended-end: 선을 늘려 새 끝에 둠 /
 * started: 선이 없어(앵커 0개) 앵커와 선 밖 역을 함께 만듦.
 */
export type StationPlacement = 'anchor' | 'snapped' | 'extended-start' | 'extended-end' | 'started'
export type PlacedStation = { route: ScenarioRoute; stationId: string; placement: StationPlacement }

/**
 * 역 추가 도구. 가까운 앵커를 우선하고, 선 위 가장 가까운 점이 isNear로 화면 범위 안이면 그 점에 둔다.
 * 모두 멀면 가까운 끝 쪽으로 선을 늘려 새 끝에 둔다.
 * 판정할 수 없으면(null) 역을 추가하지 않고 오류로 안내한다.
 * 앵커가 0~1개이면 새 위치 클릭으로 선을 시작한다. sole anchor 근처는 그 앵커를 재사용한다.
 */
export function placeStation(route: ScenarioRoute, point: Coordinate, isNear: NearTest, station: Pick<ScenarioStation, 'id' | 'name'>, isAnchorNear: NearTest = isNear): PlacedStation {
  if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  if (route.stations.length >= MAX_ROUTE_STATIONS) throw Error(`정차역은 ${MAX_ROUTE_STATIONS}개까지 둘 수 있습니다.`)
  const anchors = routeAlignment(route).anchors
  const base = { id: station.id, name: station.name }
  const segments = routeSegments(route)
  const anchor = nearbyAnchor(anchors, point, isAnchorNear)
  if (anchor !== null) {
    const along = segments.length ? anchorAlong(anchor, segments.length) : undefined
    const created: ScenarioStation = { ...base, coordinate: [anchors[anchor][0], anchors[anchor][1]], ...(along && { along }) }
    return { route: syncRouteStations(route, [...route.stations, created], segments), stationId: base.id, placement: 'anchor' }
  }
  if (segments.length) {
    const projection = projectToSegments(segments, point)!
    const near = isNear(projection.coordinate)
    if (near === null) throw Error(UNMEASURABLE_MESSAGE)
    if (near) {
      return { route: syncRouteStations(route, [...route.stations, { ...base, coordinate: projection.coordinate, along: projection.along }], segments), stationId: base.id, placement: 'snapped' }
    }
    const atStart = planarDistance(anchors[0], point) < planarDistance(anchors[anchors.length - 1], point)
    const extended = atStart ? prependAnchor(route, point) : appendAnchor(route, point)
    const along = atStart ? { segment: 0, t: 0 } : { segment: segments.length, t: 1 }
    return { route: syncRouteStations(extended, [...extended.stations, { ...base, coordinate: [point[0], point[1]], along }]), stationId: base.id, placement: atStart ? 'extended-start' : 'extended-end' }
  }
  const extended = appendAnchor(route, point)
  // 앵커가 1개였다면 이제 구간 0 이 생겼으므로 새 역은 그 끝(t=1)에 붙는다. 0개였다면 아직 선이 없어 선 밖 역이다.
  const created: ScenarioStation = anchors.length === 1 ? { ...base, coordinate: [point[0], point[1]], along: { segment: 0, t: 1 } } : { ...base, coordinate: [point[0], point[1]] }
  return { route: syncRouteStations(extended, [...extended.stations, created]), stationId: base.id, placement: anchors.length === 1 ? 'extended-end' : 'started' }
}

function nearbyAnchor(anchors: Coordinate[], point: Coordinate, isNear: NearTest): number | null {
  let selected: number | null = null, distance = Infinity
  anchors.forEach((anchor, index) => {
    if (isNear(anchor) !== true) return
    const next = planarDistance(anchor, point)
    if (next < distance) { selected = index; distance = next }
  })
  return selected
}
const anchorAlong = (index: number, count: number) => index < count ? { segment: index, t: 0 } : { segment: count - 1, t: 1 }

const requireStation = (route: ScenarioRoute, index: number) => {
  const station = route.stations[index]
  if (!station) throw Error('역을 다시 선택해 주세요.')
  return station
}

/** 선 밖 역을 선 위 가장 가까운 점에 붙인다. 구간이 없으면 오류. */
export function attachStation(route: ScenarioRoute, index: number): ScenarioRoute {
  const station = requireStation(route, index)
  const segments = routeSegments(route)
  const projection = projectToSegments(segments, station.coordinate)
  if (!projection) throw Error('붙일 선이 없습니다. 먼저 노선을 두 점 이상 그려 주세요.')
  return syncRouteStations(route, route.stations.map((item, i) => i === index ? { ...item, along: projection.along, coordinate: projection.coordinate } : item), segments)
}

/** 역 드래그. 선 위 역은 드래그 점을 선에 투영해 선을 따라서만, 선 밖 역은 자유롭게 움직인다. */
export function moveStation(route: ScenarioRoute, index: number, point: Coordinate, isNear?: NearTest): ScenarioRoute {
  if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  const station = requireStation(route, index)
  // 투영과 역 재계산이 같은 샘플 결과를 쓴다(드래그 중 매 프레임 호출되므로 한 번만 샘플링).
  const segments = routeSegments(route)
  const projection = station.along ? projectToSegments(segments, point) : null
  const anchors = isNear ? routeAlignment(route).anchors : []
  const anchor = isNear ? nearbyAnchor(anchors, point, isNear) : null
  const moved: ScenarioStation = anchor !== null
    ? { ...station, ...(segments.length && { along: anchorAlong(anchor, segments.length) }), coordinate: [anchors[anchor][0], anchors[anchor][1]] }
    : projection ? { ...station, along: projection.along, coordinate: projection.coordinate } : { ...station, coordinate: [point[0], point[1]] }
  return syncRouteStations(route, route.stations.map((item, i) => i === index ? moved : item), segments)
}

export const stationIndexById = (route: ScenarioRoute, id: string | null | undefined): number => id ? route.stations.findIndex(station => station.id === id) : -1

type Selection = { kind: string; index: number } | null
/** 역 선택을 편집 전 역 ID 기준으로 편집 뒤 배열 위치에 다시 맞춘다. 역이 사라졌으면 선택을 푼다. 다른 선택은 그대로. */
export function remapStationSelection<T extends Selection>(selection: T, before: ScenarioRoute, after: ScenarioRoute): T | null {
  if (!selection || selection.kind !== 'station') return selection
  const index = stationIndexById(after, before.stations[selection.index]?.id)
  if (index < 0) return null
  return index === selection.index ? selection : { ...selection, index }
}
