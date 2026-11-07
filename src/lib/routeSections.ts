import { MAX_ALIGNMENT_POINTS, moveAnchor } from './alignment'
import { ALONG_TOLERANCE_METRES, planarDistance } from './stationAlong'
import { MAX_ROUTE_BRANCHES } from './scenario'
import { MAX_ROUTE_STATIONS } from './stationEditing'
import type { Coordinate, RouteBranch, Scenario, ScenarioRoute, ScenarioStation } from '../types'

/**
 * 노선 분기 편집(#99 2단계). 편집기의 선형·역 편집 함수는 모두 `routes[0]`의 geometry·stations·alignment 를 고친다.
 * 분기를 고르면 그 분기를 routes[0] 자리에 놓은 "구간 뷰"를 만들고, 본선은 표시용 표식 분기로 옮겨 둔다.
 * 편집이 끝나면 persistSection 으로 원래 트리(본선 + branches)로 되돌린다. 뷰는 저장·내보내기하지 않는다.
 */

/** 구간 뷰에서 본선을 담는 표식 분기의 ID. 지도 피처의 branchId 로 쓰인다(파일에는 저장되지 않음). */
export const TRUNK_SECTION_ID = '__railsketch_trunk_section__'
type SectionMeta = { id: string; name?: string; fromStationId: string }
type SectionMarker = RouteBranch & { section: SectionMeta }
const MAX_BRANCH_NAME = 100
const isMarker = (branch: RouteBranch): branch is SectionMarker => branch.id === TRUNK_SECTION_ID && 'section' in branch

const views = new WeakMap<Scenario, Map<string, Scenario>>()
const originals = new WeakMap<Scenario, Scenario>()

/** routes[0]의 분기 branchId 를 편집 대상으로 놓은 뷰. 분기가 없으면 source 그대로(본선 편집). 같은 입력에는 같은 객체를 돌려준다. */
export function sectionView(source: Scenario, branchId: string | null): Scenario {
  const route = source.routes[0]
  const index = branchId === null ? -1 : route?.branches?.findIndex(branch => branch.id === branchId) ?? -1
  if (!route || index < 0) return source
  let cache = views.get(source)
  if (!cache) { cache = new Map(); views.set(source, cache) }
  const cached = cache.get(branchId!)
  if (cached) return cached
  const branch = route.branches![index]
  const marker: SectionMarker = { id: TRUNK_SECTION_ID, fromStationId: TRUNK_SECTION_ID, geometry: route.geometry, stations: route.stations, ...(route.alignment && { alignment: route.alignment }), section: { id: branch.id, ...(branch.name !== undefined && { name: branch.name }), fromStationId: branch.fromStationId } }
  const { id, name, geometry: _geometry, stations: _stations, alignment: _alignment, branches, ...rest } = route
  const viewRoute: ScenarioRoute = { id, name, geometry: branch.geometry, stations: branch.stations, ...(branch.alignment && { alignment: branch.alignment }), branches: branches!.map((item, i) => i === index ? marker : item), ...rest }
  const view: Scenario = { ...source, routes: [viewRoute, ...source.routes.slice(1)] }
  cache.set(branchId!, view)
  originals.set(view, source)
  return view
}

/** 지금 편집 중인 분기 ID. 본선이면 null. */
export function sectionBranchId(scenario: Scenario): string | null {
  return scenario.routes[0]?.branches?.find(isMarker)?.section.id ?? null
}

/** 구간 뷰(또는 뷰를 고친 결과)를 원래 트리로 되돌린다. 뷰가 아니면 그대로 돌려준다. */
export function persistSection(scenario: Scenario): Scenario {
  const original = originals.get(scenario)
  if (original) return original
  const route = scenario.routes[0]
  const marker = route?.branches?.find(isMarker)
  if (!route || !marker) return scenario
  const { id, name, geometry, stations, alignment, branches, ...rest } = route
  const edited: RouteBranch = { id: marker.section.id, ...(marker.section.name !== undefined && { name: marker.section.name }), fromStationId: marker.section.fromStationId, geometry, stations, ...(alignment && { alignment }) }
  const restored: ScenarioRoute = { id, name, geometry: marker.geometry, stations: marker.stations, ...(marker.alignment && { alignment: marker.alignment }), branches: branches!.map(item => isMarker(item) ? edited : item), ...rest }
  return { ...scenario, routes: [restored, ...scenario.routes.slice(1)] }
}

const same = (a: Coordinate | undefined, b: Coordinate | undefined) => !!a && !!b && a[0] === b[0] && a[1] === b[1]
const asRoute = (branch: RouteBranch): ScenarioRoute => ({ id: branch.id, name: branch.name ?? '', geometry: branch.geometry, stations: branch.stations, ...(branch.alignment && { alignment: branch.alignment }) })
const fromRoute = (branch: RouteBranch, route: ScenarioRoute): RouteBranch => ({ id: branch.id, ...(branch.name !== undefined && { name: branch.name }), fromStationId: branch.fromStationId, geometry: route.geometry, stations: route.stations, ...(route.alignment && { alignment: route.alignment }) })

export const BRANCH_JUNCTION_MESSAGE = '분기가 시작되는 역은 지우거나 선에서 뗄 수 없습니다. 먼저 그 역에서 갈라지는 분기를 삭제해 주세요.'
export const BRANCH_START_MESSAGE = '분기의 시작점은 분기역에 고정됩니다. 분기역을 옮기려면 그 역이 있는 구간을 골라 역을 끌어 주세요.'
export const BRANCH_POINTS_MESSAGE = '분기에는 선형 점이 2개 이상 필요합니다. 분기를 없애려면 분기 삭제를 눌러 주세요.'

/**
 * 편집 뒤 분기 트리를 맞춘다(저장 형식 2 검증과 같은 규칙). before·next 는 저장 형태(구간 뷰 아님)다.
 * - 분기역이 옮겨졌고 분기 시작점은 그대로면 분기 시작 앵커를 분기역으로 따라 옮긴다(하위 분기도 차례로).
 * - 분기역이 사라지거나 선 밖이 되면, 또는 분기 자체의 시작점이 분기역에서 벗어나면 편집을 거부한다.
 * - 분기를 합친 노선 하나의 선형 점·역 상한도 여기서 막는다.
 */
export function settleBranches(before: Scenario, next: Scenario): Scenario {
  let changed = false
  const routes = next.routes.map(route => {
    if (!route.branches?.length) return route
    const previous = before.routes.find(item => item.id === route.id)
    const onLine = new Map<string, ScenarioStation>(route.stations.filter(station => station.along).map(station => [station.id, station]))
    let routeChanged = false
    const branches = route.branches.map(branch => {
      const junction = onLine.get(branch.fromStationId)
      if (!junction) throw Error(BRANCH_JUNCTION_MESSAGE)
      if (branch.geometry.coordinates.length < 2) throw Error(BRANCH_POINTS_MESSAGE)
      let settled = branch
      const start = branch.geometry.coordinates[0]
      if (planarDistance(start, junction.coordinate) > ALONG_TOLERANCE_METRES) {
        const old = previous?.branches?.find(item => item.id === branch.id)
        if (!old || !same(old.geometry.coordinates[0], start)) throw Error(BRANCH_START_MESSAGE)
        settled = fromRoute(branch, moveAnchor(asRoute(branch), 0, junction.coordinate))
        routeChanged = true
      }
      for (const station of settled.stations) if (station.along) onLine.set(station.id, station)
      return settled
    })
    const points = route.geometry.coordinates.length + branches.reduce((n, branch) => n + branch.geometry.coordinates.length, 0)
    const stations = route.stations.length + branches.reduce((n, branch) => n + branch.stations.length, 0)
    if (points > MAX_ALIGNMENT_POINTS || stations > MAX_ROUTE_STATIONS) throw Error(`분기를 합친 노선 하나의 선형 점은 ${MAX_ALIGNMENT_POINTS}개, 역은 ${MAX_ROUTE_STATIONS}개까지입니다.`)
    if (!routeChanged) return route
    changed = true
    return { ...route, branches }
  })
  return changed ? { ...next, routes } : next
}

/** 노선 안 모든 구간(본선 + 분기)의 선 위 역 가운데 id 를 찾는다. */
function lineStation(route: ScenarioRoute, stationId: string): ScenarioStation | undefined {
  return [route.stations, ...(route.branches ?? []).map(branch => branch.stations)].flat().find(station => station.id === stationId && station.along)
}

/** 선 위 정차역 fromStationId 에서 point 로 가는 새 분기를 덧붙인다. 분기는 배열 끝에 붙으므로 트리 순서(부모가 앞)가 지켜진다. */
export function addBranch(route: ScenarioRoute, fromStationId: string, point: Coordinate, id: string): { route: ScenarioRoute; branch: RouteBranch } {
  if ((route.branches?.length ?? 0) >= MAX_ROUTE_BRANCHES) throw Error(`노선 분기는 ${MAX_ROUTE_BRANCHES}개까지 둘 수 있습니다.`)
  const junction = lineStation(route, fromStationId)
  if (!junction) throw Error('분기는 선 위 정차역에서만 시작할 수 있습니다.')
  if (planarDistance(junction.coordinate, point) <= ALONG_TOLERANCE_METRES) throw Error('분기역에서 조금 떨어진 곳을 클릭해 주세요.')
  // 분기 이름은 역 이름과 같이 100자까지라, 긴 역 이름에서 만든 기본 이름은 잘라 저장 검증을 통과하게 한다.
  const names = new Set((route.branches ?? []).map(branch => branch.name))
  const clip = (text: string) => text.slice(0, MAX_BRANCH_NAME)
  let name = clip(`${junction.name} 분기`)
  for (let n = 2; names.has(name); n++) { const suffix = ` 분기 ${n}`; name = clip(junction.name).slice(0, MAX_BRANCH_NAME - suffix.length) + suffix }
  const branch: RouteBranch = { id, name, fromStationId, geometry: { type: 'LineString', coordinates: [[junction.coordinate[0], junction.coordinate[1]], [point[0], point[1]]] }, stations: [] }
  return { route: { ...route, branches: [...(route.branches ?? []), branch] }, branch }
}

/** 분기와 그 분기에서 (하위로) 갈라진 분기들의 ID. 트리 순서상 하위 분기는 항상 뒤에 있다. */
export function branchSubtree(route: ScenarioRoute, branchId: string): Set<string> {
  const removed = new Set<string>()
  const removedStations = new Set<string>()
  for (const branch of route.branches ?? []) {
    if (branch.id !== branchId && !removedStations.has(branch.fromStationId)) continue
    removed.add(branch.id)
    for (const station of branch.stations) removedStations.add(station.id)
  }
  return removed
}

/** 분기를 하위 분기와 함께 지운다. 분기가 모두 없어지면 branches 필드도 없앤다(빈 배열은 저장하지 않음). */
export function removeBranch(route: ScenarioRoute, branchId: string): ScenarioRoute {
  const removed = branchSubtree(route, branchId)
  const branches = (route.branches ?? []).filter(branch => !removed.has(branch.id))
  const { branches: _branches, ...rest } = route
  if (!branches.length) return rest
  // 키 순서(id, name, geometry, stations, alignment?, branches?, …)를 지킨다.
  const { id, name, geometry, stations, alignment, ...others } = rest
  return { id, name, geometry, stations, ...(alignment && { alignment }), branches, ...others }
}

/** 분기 이름 바꾸기. 앞뒤 공백은 지우고, 빈 이름은 저장하지 않는다(표시는 노선 이름). 키 순서 id, name?, fromStationId, … 를 지킨다. */
export function renameBranch(route: ScenarioRoute, branchId: string, rawName: string): ScenarioRoute {
  const name = rawName.trim().slice(0, MAX_BRANCH_NAME)
  return { ...route, branches: (route.branches ?? []).map(branch => {
    if (branch.id !== branchId) return branch
    const { id, name: _name, ...rest } = branch
    return { id, ...(name && { name }), ...rest }
  }) }
}

/** 구간 선택 탭 이름. 이름이 없는 분기는 노선 이름으로 보인다. */
export const branchLabel = (route: Pick<ScenarioRoute, 'name'>, branch: Pick<RouteBranch, 'name'>) => branch.name || route.name
