import type { Coordinate, Scenario, ScenarioRoute, ScenarioStation } from '../types'
import { isCoordinate, moveAnchor, pinStationToCoordinate, routeAlignment } from './alignment'
import { ALONG_TOLERANCE_METRES, planarDistance } from './stationAlong'

export const INTERCHANGE_ANCHOR_MESSAGE = '환승역 앵커는 삭제할 수 없습니다. 먼저 환승 연결을 해제해 주세요.'
export type InterchangeMember = { route: ScenarioRoute; station: ScenarioStation }
export const interchangeMembers = (scenario: Scenario, interchangeId: string): InterchangeMember[] => scenario.routes.flatMap(route => route.stations.filter(station => station.interchangeId === interchangeId).map(station => ({ route, station })))

/** A shared station is an explicit junction at an anchor; crossing lines never create one. */
export function stationAnchorIndex(route: ScenarioRoute, station: ScenarioStation): number | null {
  const along = station.along
  if (!along || (along.t !== 0 && along.t !== 1)) return null
  const anchors = routeAlignment(route).anchors
  const index = along.segment + (along.t === 1 ? 1 : 0)
  return index >= 0 && index < anchors.length && planarDistance(anchors[index], station.coordinate) <= ALONG_TOLERANCE_METRES ? index : null
}

export function validateInterchanges(scenario: Pick<Scenario, 'routes'>): void {
  const groups = new Map<string, InterchangeMember[]>()
  for (const route of scenario.routes) for (const station of route.stations) {
    if (!station.interchangeId) continue
    const group = groups.get(station.interchangeId) ?? []
    group.push({ route, station }); groups.set(station.interchangeId, group)
  }
  for (const members of groups.values()) {
    if (members.length < 2) throw Error('환승 연결에는 서로 다른 노선의 역이 두 개 이상 있어야 합니다.')
    if (new Set(members.map(member => member.route.id)).size !== members.length) throw Error('같은 노선의 여러 역을 하나의 환승역으로 연결할 수 없습니다.')
    const reference = members[0].station
    for (const { route, station } of members) {
      if (stationAnchorIndex(route, station) === null) throw Error('환승역은 노선의 앵커에 있어야 합니다.')
      if (station.name !== reference.name || planarDistance(station.coordinate, reference.coordinate) > ALONG_TOLERANCE_METRES) throw Error('환승역의 이름과 위치가 연결된 노선에서 일치하지 않습니다.')
    }
  }
}

function requireStation(scenario: Scenario, routeId: string, stationId: string): InterchangeMember {
  const route = scenario.routes.find(item => item.id === routeId)
  const station = route?.stations.find(item => item.id === stationId)
  if (!route || !station) throw Error('연결할 노선과 역을 다시 선택해 주세요.')
  return { route, station }
}

function withoutInterchange(station: ScenarioStation): ScenarioStation {
  const { interchangeId: _interchangeId, ...rest } = station
  return rest
}
function removeSingletons(scenario: Scenario): Scenario {
  const counts = new Map<string, number>()
  for (const route of scenario.routes) for (const station of route.stations) if (station.interchangeId) counts.set(station.interchangeId, (counts.get(station.interchangeId) ?? 0) + 1)
  return { ...scenario, routes: scenario.routes.map(route => ({ ...route, stations: route.stations.map(station => station.interchangeId && counts.get(station.interchangeId) === 1 ? withoutInterchange(station) : station) })) }
}

/** Link source to the target's name and location, merging their explicitly selected groups. */
export function linkInterchange(scenario: Scenario, sourceRouteId: string, sourceStationId: string, targetRouteId: string, targetStationId: string): Scenario {
  const source = requireStation(scenario, sourceRouteId, sourceStationId), target = requireStation(scenario, targetRouteId, targetStationId)
  if (sourceRouteId === targetRouteId) throw Error('다른 노선의 역을 선택해 주세요.')
  const groupIds = new Set([source.station.interchangeId, target.station.interchangeId].filter((id): id is string => !!id))
  const members = scenario.routes.flatMap(route => route.stations.filter(station =>
    (route.id === sourceRouteId && station.id === sourceStationId) ||
    (route.id === targetRouteId && station.id === targetStationId) ||
    (!!station.interchangeId && groupIds.has(station.interchangeId))).map(station => ({ route, station })))
  if (new Set(members.map(member => member.route.id)).size !== members.length) throw Error('같은 노선의 여러 역을 하나의 환승역으로 연결할 수 없습니다.')
  if (members.some(({ route }) => routeAlignment(route).anchors.length < 2)) throw Error('환승 연결 전에 노선을 두 점 이상 그려 주세요.')
  const interchangeId = target.station.interchangeId ?? source.station.interchangeId ?? crypto.randomUUID()
  const memberByRoute = new Map(members.map(member => [member.route.id, member.station.id]))
  const routes = scenario.routes.map(route => {
    const memberId = memberByRoute.get(route.id)
    if (!memberId) return route
    const index = route.stations.findIndex(station => station.id === memberId)
    const station = route.stations[index], anchor = stationAnchorIndex(route, station)
    const pinned = anchor === null ? pinStationToCoordinate(route, index, target.station.coordinate, target.station.name)
      : station.coordinate[0] === target.station.coordinate[0] && station.coordinate[1] === target.station.coordinate[1] ? route : moveAnchor(route, anchor, target.station.coordinate)
    return { ...pinned, stations: pinned.stations.map(item => item.id === memberId ? { ...item, name: target.station.name, interchangeId } : item) }
  })
  const linked = moveJunction({ ...scenario, routes }, interchangeId, target.station.coordinate)
  validateInterchanges(linked)
  return linked
}

/** Unlink just this route's stop and clear the group when only one member remains. */
export function unlinkInterchange(scenario: Scenario, routeId: string, stationId: string): Scenario {
  requireStation(scenario, routeId, stationId)
  return removeSingletons({ ...scenario, routes: scenario.routes.map(route => route.id === routeId ? { ...route, stations: route.stations.map(station => station.id === stationId ? withoutInterchange(station) : station) } : route) })
}

/** Move only each member's junction anchor, leaving all other anchors in place. */
export function moveInterchangeStation(scenario: Scenario, routeId: string, stationId: string, point: Coordinate): Scenario {
  if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  const selected = requireStation(scenario, routeId, stationId)
  if (!selected.station.interchangeId) throw Error('환승 연결된 역을 선택해 주세요.')
  const moved = moveJunction(scenario, selected.station.interchangeId, point)
  validateInterchanges(moved)
  return moved
}

function moveJunction(scenario: Scenario, interchangeId: string, point: Coordinate): Scenario {
  const pending = [interchangeId], groups = new Set<string>(), anchorsByRoute = new Map<string, Set<number>>()
  // Two separately named junctions can use one anchor. Keep both groups coherent
  // when that anchor moves, without merging their explicit identities.
  while (pending.length) {
    const group = pending.pop()!
    if (groups.has(group)) continue
    groups.add(group)
    for (const { route, station } of interchangeMembers(scenario, group)) {
      const anchor = stationAnchorIndex(route, station)
      if (anchor === null) throw Error(INTERCHANGE_ANCHOR_MESSAGE)
      const indices = anchorsByRoute.get(route.id) ?? new Set<number>()
      indices.add(anchor); anchorsByRoute.set(route.id, indices)
      for (const other of route.stations) if (other.interchangeId && stationAnchorIndex(route, other) === anchor) pending.push(other.interchangeId)
    }
  }
  return { ...scenario, routes: scenario.routes.map(route => {
    let moved = route
    for (const anchor of anchorsByRoute.get(route.id) ?? []) {
      const current = routeAlignment(moved).anchors[anchor]
      if (current[0] !== point[0] || current[1] !== point[1]) moved = moveAnchor(moved, anchor, point)
    }
    return moved
  }) }
}

/** Apply an ordinary route edit to all junction peers and repair groups after deletion. */
export function reconcileInterchanges(before: Scenario, next: Scenario, editedRouteId: string): Scenario {
  let result = removeSingletons(next)
  const previous = before.routes.find(route => route.id === editedRouteId)
  const edited = result.routes.find(route => route.id === editedRouteId)
  if (!previous || !edited) { validateInterchanges(result); return result }
  const beforeAnchors = routeAlignment(previous).anchors, afterAnchors = routeAlignment(edited).anchors
  for (const old of previous.stations) {
    if (!old.interchangeId) continue
    const current = result.routes.find(route => route.id === editedRouteId)!.stations.find(station => station.id === old.id)
    if (!current?.interchangeId) continue
    const oldAnchor = stationAnchorIndex(previous, old), newAnchor = stationAnchorIndex(edited, current)
    if (newAnchor === null || (afterAnchors.length < beforeAnchors.length && oldAnchor !== null && !afterAnchors.some(anchor => anchor[0] === beforeAnchors[oldAnchor][0] && anchor[1] === beforeAnchors[oldAnchor][1]))) throw Error(INTERCHANGE_ANCHOR_MESSAGE)
    if (current.name !== old.name) result = { ...result, routes: result.routes.map(route => ({ ...route, stations: route.stations.map(station => station.interchangeId === current.interchangeId ? { ...station, name: current.name } : station) })) }
    if (current.coordinate[0] !== old.coordinate[0] || current.coordinate[1] !== old.coordinate[1]) result = moveJunction(result, current.interchangeId, current.coordinate)
  }
  validateInterchanges(result)
  return result
}
