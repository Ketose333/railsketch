import type { Coordinate, RouteAlignment, ScenarioRoute, ScenarioStation } from '../types'
import { planarDistance, polylineLength, projectToSegments, remapForRemovedAnchor, syncStations, type AlongRemap } from './stationAlong'

export const MAX_ALIGNMENT_POINTS = 2000
export const CURVE_FLATNESS_METRES = 2
export const MAX_CURVE_DEPTH = 18
export const MAX_CURVE_SEGMENTS = 1024
export const MAX_CURVE_SPAN_DEGREES = 2
export const MAX_CURVE_LATITUDE = 85
const METRES_PER_DEGREE = 6371000 * Math.PI / 180
const LIMIT_MESSAGE = '편집 점이 너무 많습니다. 점을 줄이거나 구간을 나눠 주세요.'
const RANGE_MESSAGE = '구간이 너무 길거나 지원 범위 밖입니다. 점을 추가해 나눠 주세요.'

export function isCoordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length === 2 && typeof value[0] === 'number' && Number.isFinite(value[0]) && value[0] >= -180 && value[0] <= 180 && typeof value[1] === 'number' && Number.isFinite(value[1]) && value[1] >= -90 && value[1] <= 90
}
const copy = (point: Coordinate): Coordinate => [point[0], point[1]]
const midpoint = (a: Coordinate, b: Coordinate): Coordinate => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

const PATH_MESSAGE = '도로 참고 경로 정보가 올바르지 않습니다.'
const same = (a: Coordinate, b: Coordinate) => a[0] === b[0] && a[1] === b[1]

/**
 * paths·cubicControls는 선택 필드다. 있으면 길이는 controls와 같고 구간마다 하나만 활성화한다.
 * non-null path는 유효 좌표 2점 이상·정확한 양끝 앵커를 요구한다. 기존 파일에 선택 필드를 덧붙이지 않는다.
 */
export function parseAlignment(value: unknown): RouteAlignment {
  if (!value || typeof value !== 'object') throw Error('곡선 편집 정보가 올바르지 않습니다.')
  const data = value as Record<string, unknown>
  if (!Array.isArray(data.anchors) || data.anchors.length > MAX_ALIGNMENT_POINTS || !data.anchors.every(isCoordinate) || !Array.isArray(data.controls) || data.controls.length !== Math.max(data.anchors.length - 1, 0) || !data.controls.every(point => point === null || isCoordinate(point))) throw Error('곡선 편집점과 제어점 정보가 올바르지 않습니다.')
  const anchors = data.anchors.map(copy)
  const controls = data.controls.map(point => point === null ? null : copy(point))
  const cubicControls = data.cubicControls === undefined ? undefined : (() => {
    if (!Array.isArray(data.cubicControls) || data.cubicControls.length !== controls.length) throw Error('S자 곡선 제어점 정보가 올바르지 않습니다.')
    return data.cubicControls.map((pair: unknown, index: number): [Coordinate, Coordinate] | null => {
      if (pair === null) return null
      if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(isCoordinate) || controls[index] !== null) throw Error('S자 곡선 제어점 정보가 올바르지 않습니다.')
      return [copy(pair[0]), copy(pair[1])]
    })
  })()
  if (data.paths === undefined) return { anchors, controls, ...(cubicControls && { cubicControls }) }
  if (!Array.isArray(data.paths) || data.paths.length !== controls.length) throw Error(PATH_MESSAGE)
  const paths = data.paths.map((path: unknown, index: number) => {
    if (path === null) return null
    if (!Array.isArray(path) || path.length < 2 || path.length > MAX_ALIGNMENT_POINTS || !path.every(isCoordinate) || controls[index] !== null || cubicControls?.[index] || !same(path[0], anchors[index]) || !same(path[path.length - 1], anchors[index + 1])) throw Error(PATH_MESSAGE)
    return path.map(copy)
  })
  return { anchors, controls, paths, ...(cubicControls && { cubicControls }) }
}

type SegmentSamples = { points: Coordinate[]; parameters: number[] }
function sampleSegment(a: Coordinate, control: Coordinate | null, b: Coordinate, path: Coordinate[] | null = null, cubic: [Coordinate, Coordinate] | null = null): SegmentSamples {
  if (path) return { points: path.map(copy), parameters: path.map((_, index) => index / (path.length - 1)) }
  if (control === null && cubic === null) return { points: [copy(a), copy(b)], parameters: [0, 1] }
  const points = [a, ...(cubic ?? [control!]), b]
  const lon = points.map(point => point[0]), lat = points.map(point => point[1])
  if (Math.max(...lon) - Math.min(...lon) > MAX_CURVE_SPAN_DEGREES || Math.max(...lat) - Math.min(...lat) > MAX_CURVE_SPAN_DEGREES || lat.some(value => Math.abs(value) > MAX_CURVE_LATITUDE)) throw Error(RANGE_MESSAGE)
  // Use the largest cosine within the latitude range: conservative east/west scale.
  // |C - (A+B)/2|/2 bounds the quadratic's distance from its parameterized chord,
  // including collinear overshoot and coincident endpoints (perpendicular distance does not).
  const minAbsLatitude = Math.min(...lat) <= 0 && Math.max(...lat) >= 0 ? 0 : Math.min(...lat.map(Math.abs))
  const xScale = METRES_PER_DEGREE * Math.cos(minAbsLatitude * Math.PI / 180)
  const sampled = [copy(a)], parameters = [0]
  const append = (end: Coordinate, parameter: number) => {
    if (sampled.length > MAX_CURVE_SEGMENTS) throw Error(LIMIT_MESSAGE)
    sampled.push(copy(end)); parameters.push(parameter)
  }
  function subdivide(start: Coordinate, c: Coordinate, end: Coordinate, depth: number, from: number, to: number) {
    const middle = midpoint(start, end)
    const error = Math.hypot((c[0] - middle[0]) * xScale, (c[1] - middle[1]) * METRES_PER_DEGREE) / 2
    if (error <= CURVE_FLATNESS_METRES) {
      append(end, to)
      return
    }
    if (depth >= MAX_CURVE_DEPTH) throw Error(LIMIT_MESSAGE)
    const left = midpoint(start, c), right = midpoint(c, end), split = midpoint(left, right)
    const parameter = (from + to) / 2
    subdivide(start, left, split, depth + 1, from, parameter)
    subdivide(split, right, end, depth + 1, parameter, to)
  }
  function subdivideCubic(start: Coordinate, c1: Coordinate, c2: Coordinate, end: Coordinate, depth: number, from: number, to: number) {
    // The convex hull of the difference from the parameterized chord bounds
    // every point, including loops and collinear overshoot.
    const chord1: Coordinate = [(2 * start[0] + end[0]) / 3, (2 * start[1] + end[1]) / 3]
    const chord2: Coordinate = [(start[0] + 2 * end[0]) / 3, (start[1] + 2 * end[1]) / 3]
    const error = Math.max(...[[c1, chord1], [c2, chord2]].map(([c, chord]) => Math.hypot((c[0] - chord[0]) * xScale, (c[1] - chord[1]) * METRES_PER_DEGREE)))
    if (error <= CURVE_FLATNESS_METRES) { append(end, to); return }
    if (depth >= MAX_CURVE_DEPTH) throw Error(LIMIT_MESSAGE)
    const p = midpoint(start, c1), q = midpoint(c1, c2), r = midpoint(c2, end)
    const s = midpoint(p, q), t = midpoint(q, r), split = midpoint(s, t), parameter = (from + to) / 2
    subdivideCubic(start, p, s, split, depth + 1, from, parameter)
    subdivideCubic(split, t, r, end, depth + 1, parameter, to)
  }
  if (cubic) subdivideCubic(a, cubic[0], cubic[1], b, 0, 0, 1)
  else subdivide(a, control!, b, 0, 0, 1)
  return { points: sampled, parameters }
}

export function sampleAlignmentSegments(alignment: RouteAlignment): Coordinate[][] {
  const clean = parseAlignment(alignment)
  let total = clean.anchors.length ? 1 : 0
  return clean.controls.map((control, index) => {
    const sampled = sampleSegment(clean.anchors[index], control, clean.anchors[index + 1], clean.paths?.[index] ?? null, clean.cubicControls?.[index] ?? null).points
    total += sampled.length - 1
    if (total > MAX_ALIGNMENT_POINTS) throw Error(LIMIT_MESSAGE)
    return sampled
  })
}
export function sampleAlignment(alignment: RouteAlignment): Coordinate[] {
  const segments = sampleAlignmentSegments(alignment)
  return segments.length ? [copy(alignment.anchors[0]), ...segments.flatMap(segment => segment.slice(1))] : alignment.anchors.map(copy)
}
export function routeAlignment(route: ScenarioRoute): RouteAlignment {
  return route.alignment ? parseAlignment(route.alignment) : { anchors: route.geometry.coordinates.map(copy), controls: Array.from({ length: Math.max(route.geometry.coordinates.length - 1, 0) }, () => null) }
}
/** All-null optional segment arrays are omitted from edited files. */
function canonical(alignment: RouteAlignment): RouteAlignment {
  const { paths, cubicControls, ...rest } = alignment
  return { ...rest, ...(paths?.some(path => path !== null) && { paths }), ...(cubicControls?.some(pair => pair !== null) && { cubicControls }) }
}
/**
 * 모든 선 편집이 거치는 마무리(#68): 새 선형을 샘플링하고, 정차역을 remap 결과에 따라 새 선 위로 옮긴 뒤 정렬한다.
 * remap 을 주지 않으면 같은 구간의 같은 t 를 유지한다.
 */
function withAlignment(route: ScenarioRoute, alignment: RouteAlignment, remap?: AlongRemap): ScenarioRoute {
  const clean = parseAlignment(canonical(alignment))
  const segments = sampleAlignmentSegments(clean)
  const coordinates = segments.length ? [copy(clean.anchors[0]), ...segments.flatMap(segment => segment.slice(1))] : clean.anchors.map(copy)
  return { ...route, alignment: clean, geometry: { type: 'LineString', coordinates }, stations: syncStations(route.stations, segments, remap) }
}
/** 노선의 앵커 구간별 샘플 선. 역의 along 은 이 배열을 기준으로 한다. */
export const routeSegments = (route: ScenarioRoute): Coordinate[][] => sampleAlignmentSegments(routeAlignment(route))
/** 선형은 그대로 두고 역 좌표 재계산과 정렬만 한다(역 추가·이동·붙이기 뒤). */
export function syncRouteStations(route: ScenarioRoute, stations: ScenarioStation[] = route.stations, segments: Coordinate[][] = routeSegments(route)): ScenarioRoute {
  return { ...route, stations: syncStations(stations, segments) }
}
/** 앵커가 1개에서 2개가 될 때, 원래 앵커와 좌표가 정확히 같은 선 밖 역을 그 앵커 위치(t)로 붙인다. */
function attachAtSoleAnchor(anchor: Coordinate, t: number, shift: number): AlongRemap {
  return station => station.along ? { segment: station.along.segment + shift, t: station.along.t } : same(station.coordinate, anchor) ? { segment: 0, t } : null
}
function requireIndex(index: number, length: number) {
  if (!Number.isInteger(index) || index < 0 || index >= length) throw Error('편집할 구간 또는 점을 다시 선택해 주세요.')
}
export function appendAnchor(route: ScenarioRoute, point: Coordinate): ScenarioRoute {
  const alignment = routeAlignment(route)
  const sole = alignment.anchors.length === 1 ? copy(alignment.anchors[0]) : null
  if (alignment.anchors.length) { alignment.controls.push(null); alignment.paths?.push(null); alignment.cubicControls?.push(null) }
  alignment.anchors.push(copy(point))
  return withAlignment(route, alignment, sole ? attachAtSoleAnchor(sole, 0, 0) : undefined)
}
/**
 * 시작 쪽으로 선을 늘린다(#68). 새 구간 0 이 앞에 생기므로 기존 역의 구간 번호를 1 올린다.
 * 주의: 앵커와 구간 번호도 모두 1씩 밀린다. 호출하는 쪽이 정점(vertex), 곡선 중점(control), 구간(segment)
 * 선택을 들고 있으면 함께 1 올리거나 풀어야 한다. 지금은 역 추가 도구만 호출하고 새 역을 선택하므로 영향이 없다.
 */
export function prependAnchor(route: ScenarioRoute, point: Coordinate): ScenarioRoute {
  const alignment = routeAlignment(route)
  const sole = alignment.anchors.length === 1 ? copy(alignment.anchors[0]) : null
  if (alignment.anchors.length) { alignment.controls.unshift(null); alignment.paths?.unshift(null); alignment.cubicControls?.unshift(null) }
  alignment.anchors.unshift(copy(point))
  return withAlignment(route, alignment, sole ? attachAtSoleAnchor(sole, 1, 1) : station => station.along ? { segment: station.along.segment + 1, t: station.along.t } : null)
}
/** 시작 노선에 누적 경위도 차이를 더한다. 도로 참고 경로는 해제하고 along 은 유지한다(#73). */
export function translateRoute(route: ScenarioRoute, delta: Coordinate): ScenarioRoute {
  const shift = (point: Coordinate): Coordinate => {
    const shifted: Coordinate = [point[0] + delta[0], point[1] + delta[1]]
    if (!isCoordinate(shifted)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
    return shifted
  }
  if (!delta.every(Number.isFinite)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  // along 역은 도로 해제 뒤 새 선에서 계산한다. 해제할 path 위의 임시 좌표는 이동하지 않는다.
  const stations = route.stations.map(station => station.along ? { ...station } : { ...station, coordinate: shift(station.coordinate) })
  if (route.alignment) {
    const alignment = routeAlignment(route)
    alignment.anchors = alignment.anchors.map(shift)
    alignment.controls = alignment.controls.map(point => point === null ? null : shift(point))
    if (alignment.cubicControls) alignment.cubicControls = alignment.cubicControls.map(pair => pair === null ? null : [shift(pair[0]), shift(pair[1])])
    delete alignment.paths
    return withAlignment({ ...route, stations }, alignment)
  }
  // legacy 는 alignment 를 새로 덧붙이지 않는다.
  const translated = { ...route, geometry: { type: 'LineString' as const, coordinates: route.geometry.coordinates.map(shift) }, stations }
  return syncRouteStations(translated)
}

export function moveAnchor(route: ScenarioRoute, index: number, point: Coordinate): ScenarioRoute {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.anchors.length)
  alignment.anchors[index] = copy(point)
  // 앵커 이동은 그 앵커에 붙은 도로 참고 경로만 해제한다.
  if (alignment.paths) { if (index > 0) alignment.paths[index - 1] = null; if (index < alignment.paths.length) alignment.paths[index] = null }
  return withAlignment(route, alignment)
}
export function removeAnchor(route: ScenarioRoute, index: number): ScenarioRoute {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.anchors.length)
  const last = alignment.anchors.length - 1
  const remap = remapForRemovedAnchor(index, alignment.anchors.length, sampleAlignmentSegments(alignment).map(polylineLength))
  alignment.anchors.splice(index, 1)
  const splice = <T,>(items: T[]): (T | null)[] => index === 0 ? items.slice(1) : index === last ? items.slice(0, -1) : [...items.slice(0, index - 1), null, ...items.slice(index + 1)]
  alignment.controls = splice(alignment.controls)
  if (alignment.cubicControls) alignment.cubicControls = splice(alignment.cubicControls)
  if (alignment.paths) alignment.paths = splice(alignment.paths)
  return withAlignment(route, alignment, remap)
}

/** Add an anchor on the rendered segment, preserving its shape and station positions. */
export function insertAnchor(route: ScenarioRoute, index: number, point: Coordinate): ScenarioRoute {
  if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  const samples = sampleSegment(alignment.anchors[index], alignment.controls[index], alignment.anchors[index + 1], alignment.paths?.[index] ?? null, alignment.cubicControls?.[index] ?? null)
  const projected = projectToSegments([samples.points], point)!
  const ratio = projected.along.t
  if (ratio <= 1e-9 || ratio >= 1 - 1e-9) throw Error('이 위치에는 이미 앵커가 있습니다. 선 중간을 선택해 주세요.')
  const total = polylineLength(samples.points), distance = ratio * total
  let covered = 0, edge = 1, fraction = 0
  for (; edge < samples.points.length; edge++) {
    const length = planarDistance(samples.points[edge - 1], samples.points[edge])
    if (distance <= covered + length) { fraction = length ? Math.max(0, Math.min(1, (distance - covered) / length)) : 0; break }
    covered += length
  }
  if (edge >= samples.points.length) throw Error('노선 위 위치를 계산하지 못했습니다.')
  const parameter = samples.parameters[edge - 1] + (samples.parameters[edge] - samples.parameters[edge - 1]) * fraction
  const lerp = (a: Coordinate, b: Coordinate): Coordinate => [a[0] + (b[0] - a[0]) * parameter, a[1] + (b[1] - a[1]) * parameter]
  const a = alignment.anchors[index], b = alignment.anchors[index + 1], c = alignment.controls[index], cubic = alignment.cubicControls?.[index]
  let leftControl: Coordinate | null = null, rightControl: Coordinate | null = null
  let leftCubic: [Coordinate, Coordinate] | null = null, rightCubic: [Coordinate, Coordinate] | null = null
  if (cubic) {
    const p = lerp(a, cubic[0]), q = lerp(cubic[0], cubic[1]), r = lerp(cubic[1], b)
    const s = lerp(p, q), t = lerp(q, r)
    leftCubic = [p, s]; rightCubic = [t, r]
  } else if (c) { leftControl = lerp(a, c); rightControl = lerp(c, b) }
  if (alignment.paths?.[index]) {
    const atVertex = fraction >= 1 - 1e-12
    const left = [...samples.points.slice(0, edge), copy(projected.coordinate)]
    const right = [copy(projected.coordinate), ...samples.points.slice(edge + (atVertex ? 1 : 0))]
    alignment.paths.splice(index, 1, left, right)
  } else alignment.paths?.splice(index, 1, null, null)
  alignment.anchors.splice(index + 1, 0, copy(projected.coordinate))
  alignment.controls.splice(index, 1, leftControl, rightControl)
  alignment.cubicControls?.splice(index, 1, leftCubic, rightCubic)
  const newSegments = sampleAlignmentSegments(alignment)
  const remap: AlongRemap = station => {
    const along = station.along
    if (!along || along.segment < index) return along ?? null
    if (along.segment > index) return { segment: along.segment + 1, t: along.t }
    if (Math.abs(along.t - ratio) <= 1e-12) return { segment: index + 1, t: 0 }
    const newIndex = along.t < ratio ? index : index + 1
    const projection = projectToSegments([newSegments[newIndex]], station.coordinate)!
    return { segment: newIndex, t: projection.along.t }
  }
  return withAlignment(route, alignment, remap)
}
export function setSegmentCurved(route: ScenarioRoute, index: number, curved: boolean): ScenarioRoute {
  return setSegmentShape(route, index, curved ? 'curve' : 'straight')
}
export type SegmentShape = 'straight' | 'curve' | 's'
export function segmentShape(route: ScenarioRoute, index: number): SegmentShape {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  return alignment.cubicControls?.[index] ? 's' : alignment.controls[index] ? 'curve' : 'straight'
}
export function setSegmentShape(route: ScenarioRoute, index: number, shape: SegmentShape): ScenarioRoute {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  alignment.controls[index] = shape === 'curve' ? alignment.controls[index] ?? midpoint(alignment.anchors[index], alignment.anchors[index + 1]) : null
  if (shape === 's') {
    alignment.cubicControls ??= alignment.controls.map(() => null)
    if (!alignment.cubicControls[index]) {
      const a = alignment.anchors[index], b = alignment.anchors[index + 1]
      const dx = b[0] - a[0], dy = b[1] - a[1]
      alignment.cubicControls[index] = [[a[0] + dx / 3 - dy / 4, a[1] + dy / 3 + dx / 4], [a[0] + 2 * dx / 3 + dy / 4, a[1] + 2 * dy / 3 - dx / 4]]
    }
  } else if (alignment.cubicControls) alignment.cubicControls[index] = null
  // 곡선/직선 전환은 해당 구간의 도로 참고 경로를 명시적으로 해제한다.
  if (alignment.paths) alignment.paths[index] = null
  return withAlignment(route, alignment)
}
/** 구간 index 에 도로 참고 경로를 적용한다(양끝이 앵커와 정확히 같아야 한다). 다른 구간·역·색상은 보존한다. */
export function applyRoadPath(route: ScenarioRoute, index: number, path: Coordinate[]): ScenarioRoute {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  if (path.length > MAX_ALIGNMENT_POINTS) throw Error(LIMIT_MESSAGE)
  if (path.length < 2 || !path.every(isCoordinate) || !same(path[0], alignment.anchors[index]) || !same(path[path.length - 1], alignment.anchors[index + 1])) throw Error('도로 참고 경로의 양끝이 선택 구간과 맞지 않습니다.')
  alignment.controls[index] = null
  if (alignment.cubicControls) alignment.cubicControls[index] = null
  alignment.paths = alignment.paths ?? alignment.controls.map(() => null)
  alignment.paths[index] = path.map(copy)
  return withAlignment(route, alignment)
}

/** 구간을 대신할 조각 하나: 끝 앵커와 그 조각의 모양(직선 = 둘 다 null, 2차 곡선 control, S자 cubic). */
export type SegmentPiece = { end: Coordinate; control: Coordinate | null; cubic: [Coordinate, Coordinate] | null }
/**
 * 구간 index 를 여러 조각으로 바꾼다(#114 도로에 맞춘 곡선). 마지막 조각의 끝은 원래 끝 앵커와 같아야 한다.
 * 그 구간 위 역은 새 조각들에 다시 투영하고, 뒤 구간 역은 늘어난 구간 수만큼 번호를 민다. 그 구간의 도로 참고 경로는 없어진다.
 */
export function replaceSegment(route: ScenarioRoute, index: number, pieces: SegmentPiece[]): ScenarioRoute {
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  if (!pieces.length || !same(pieces[pieces.length - 1].end, alignment.anchors[index + 1])) throw Error('바꿀 선형의 끝이 선택 구간과 맞지 않습니다.')
  if (!pieces.every(piece => isCoordinate(piece.end) && (piece.control === null || isCoordinate(piece.control)) && (piece.cubic === null || piece.cubic.every(isCoordinate)) && !(piece.control && piece.cubic))) throw Error('바꿀 선형 정보가 올바르지 않습니다.')
  if (alignment.anchors.length + pieces.length - 1 > MAX_ALIGNMENT_POINTS) throw Error(LIMIT_MESSAGE)
  const count = pieces.length
  const cubic = alignment.cubicControls ?? alignment.controls.map(() => null)
  alignment.anchors.splice(index + 1, 0, ...pieces.slice(0, -1).map(piece => copy(piece.end)))
  alignment.controls.splice(index, 1, ...pieces.map(piece => piece.control && copy(piece.control)))
  cubic.splice(index, 1, ...pieces.map(piece => piece.cubic && [copy(piece.cubic[0]), copy(piece.cubic[1])] as [Coordinate, Coordinate]))
  alignment.cubicControls = cubic
  if (alignment.paths) alignment.paths.splice(index, 1, ...pieces.map(() => null))
  const replaced = sampleAlignmentSegments(canonical(alignment)).slice(index, index + count)
  return withAlignment(route, alignment, station => {
    const along = station.along
    if (!along) return null
    if (along.segment < index) return along
    if (along.segment > index) return { segment: along.segment + count - 1, t: along.t }
    const projection = projectToSegments(replaced, station.coordinate)
    return projection ? { segment: index + projection.along.segment, t: projection.along.t } : null
  })
}

/** Pin a station to an anchor, adding an anchor when necessary and preserving station metadata. */
export function pinStationToCoordinate(route: ScenarioRoute, index: number, coordinate: Coordinate, name?: string): ScenarioRoute {
  const selected = route.stations[index]
  if (!selected) throw Error('역을 다시 선택해 주세요.')
  const stationName = name ?? selected.name
  if (!isCoordinate(coordinate)) throw Error('기존 역 좌표를 읽지 못했습니다.')

  const alignment = routeAlignment(route)
  const segments = sampleAlignmentSegments(alignment)
  const existingAnchor = alignment.anchors.findIndex(anchor => same(anchor, coordinate))
  if (segments.length && existingAnchor >= 0) {
    const along = existingAnchor < segments.length ? { segment: existingAnchor, t: 0 } : { segment: segments.length - 1, t: 1 }
    return syncRouteStations(route, route.stations.map((station, stationIndex) => stationIndex === index ? { ...station, name: stationName, coordinate: copy(coordinate), along } : station), segments)
  }
  if (!segments.length) {
    if (alignment.anchors.length === 0) alignment.anchors.push(copy(coordinate))
    else if (alignment.anchors.length === 1) alignment.anchors[0] = copy(coordinate)
    const stations = route.stations.map((station, stationIndex) => stationIndex === index
      ? { ...station, name: stationName, coordinate: copy(coordinate) }
      : station)
    return withAlignment({ ...route, stations }, alignment)
  }

  const pointOnRoute = selected.along ?? projectToSegments(segments, coordinate)?.along
  if (!pointOnRoute) throw Error('연결할 노선 구간이 없습니다.')
  const targetSegment = pointOnRoute.segment
  const targetT = pointOnRoute.t
  const sampled = segments[targetSegment]?.map(copy)
  if (!sampled) throw Error('연결할 노선 구간을 찾지 못했습니다.')

  const stations = route.stations.map((station, stationIndex) => stationIndex === index
    ? { ...station, name: stationName, coordinate: copy(coordinate), along: { segment: targetSegment, t: targetT } }
    : station)

  const endpoint = targetT <= 1e-9 ? 'start' : targetT >= 1 - 1e-9 ? 'end' : null
  if (endpoint) {
    const anchorIndex = targetSegment + (endpoint === 'end' ? 1 : 0)
    alignment.anchors[anchorIndex] = copy(coordinate)
    alignment.paths = alignment.paths ?? alignment.controls.map(() => null)
    const affected = endpoint === 'start'
      ? [targetSegment - 1, targetSegment]
      : [targetSegment, targetSegment + 1]
    for (const segmentIndex of affected) {
      if (segmentIndex < 0 || segmentIndex >= segments.length) continue
      const path = segments[segmentIndex].map(copy)
      if (segmentIndex === anchorIndex - 1) path[path.length - 1] = copy(coordinate)
      if (segmentIndex === anchorIndex) path[0] = copy(coordinate)
      alignment.controls[segmentIndex] = null
      if (alignment.cubicControls) alignment.cubicControls[segmentIndex] = null
      alignment.paths[segmentIndex] = path
    }
    return withAlignment({ ...route, stations }, alignment)
  }

  const total = polylineLength(sampled)
  const targetDistance = total * targetT
  let covered = 0
  let splitIndex = -1
  let splitFraction = 0
  let split: Coordinate | null = null
  for (let edge = 1; edge < sampled.length; edge++) {
    const length = planarDistance(sampled[edge - 1], sampled[edge])
    if (targetDistance <= covered + length) {
      const fraction = length === 0 ? 0 : Math.max(0, Math.min(1, (targetDistance - covered) / length))
      split = [sampled[edge - 1][0] + (sampled[edge][0] - sampled[edge - 1][0]) * fraction,
        sampled[edge - 1][1] + (sampled[edge][1] - sampled[edge - 1][1]) * fraction]
      splitIndex = edge
      splitFraction = fraction
      break
    }
    covered += length
  }
  if (splitIndex < 1 || !split) throw Error('노선 위 연결 지점을 계산하지 못했습니다.')

  const atExistingVertex = splitFraction >= 1 - 1e-12
  const left = [...sampled.slice(0, splitIndex), copy(coordinate)]
  const right = [copy(coordinate), ...sampled.slice(splitIndex + (atExistingVertex ? 1 : 0))]
  alignment.anchors.splice(targetSegment + 1, 0, copy(coordinate))
  alignment.controls.splice(targetSegment, 1, null, null)
  alignment.cubicControls?.splice(targetSegment, 1, null, null)
  alignment.paths = alignment.paths ?? routeAlignment(route).controls.map(() => null)
  alignment.paths.splice(targetSegment, 1, left, right)

  const remap: AlongRemap = station => {
    const along = station.along
    if (!along) return null
    if (along.segment < targetSegment) return along
    if (along.segment > targetSegment) return { segment: along.segment + 1, t: along.t }
    if (station.id === selected.id || Math.abs(along.t - targetT) <= 1e-12) return { segment: targetSegment + 1, t: 0 }
    return along.t < targetT
      ? { segment: targetSegment, t: targetT > 0 ? along.t / targetT : 0 }
      : { segment: targetSegment + 1, t: targetT < 1 ? (along.t - targetT) / (1 - targetT) : 1 }
  }
  return withAlignment({ ...route, stations }, alignment, remap)
}

/** Connect a virtual station to a baseline station and make the route pass through its exact coordinate. */
export function connectStationToCoordinate(route: ScenarioRoute, index: number, stationId: string, name: string, coordinate: Coordinate): ScenarioRoute {
  const pinned = pinStationToCoordinate(route, index, coordinate, name)
  const selectedId = route.stations[index]?.id
  return { ...pinned, stations: pinned.stations.map(station => station.id === selectedId ? { ...station, connectsToStationId: stationId } : station) }
}
export const hasRoadPath = (route: ScenarioRoute, index: number): boolean => !!route.alignment?.paths?.[index]
export function curveHandle(alignment: RouteAlignment, index: number, handle = 0): Coordinate | null {
  if (alignment.cubicControls?.[index]) return alignment.cubicControls[index]![handle] ? copy(alignment.cubicControls[index]![handle]) : null
  const control = alignment.controls[index]
  if (!control) return null
  const a = alignment.anchors[index], b = alignment.anchors[index + 1]
  return [(a[0] + 2 * control[0] + b[0]) / 4, (a[1] + 2 * control[1] + b[1]) / 4]
}
export function moveCurveHandle(route: ScenarioRoute, index: number, point: Coordinate, handle = 0): ScenarioRoute {
  if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
  const alignment = routeAlignment(route)
  requireIndex(index, alignment.controls.length)
  if (alignment.cubicControls?.[index]) {
    requireIndex(handle, 2)
    alignment.cubicControls[index]![handle] = copy(point)
    return withAlignment(route, alignment)
  }
  if (handle !== 0) throw Error('편집할 곡선 제어점을 다시 선택해 주세요.')
  if (!alignment.controls[index]) throw Error('먼저 해당 구간을 곡선으로 전환해 주세요.')
  const middle = midpoint(alignment.anchors[index], alignment.anchors[index + 1])
  alignment.controls[index] = [2 * point[0] - middle[0], 2 * point[1] - middle[1]]
  return withAlignment(route, alignment)
}
/** Used after hitting the rendered virtual line; returns the owning anchor segment, not a sample index. */
export function nearestRouteSegment(route: ScenarioRoute, point: Coordinate): number | null {
  const segments = sampleAlignmentSegments(routeAlignment(route))
  let best = Infinity, selected: number | null = null
  const xScale = Math.cos(point[1] * Math.PI / 180)
  segments.forEach((segment, index) => {
    for (let i = 1; i < segment.length; i++) {
      const a = segment[i - 1], b = segment[i]
      const ax = (a[0] - point[0]) * xScale, ay = a[1] - point[1]
      const dx = (b[0] - a[0]) * xScale, dy = b[1] - a[1], length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length)) : 0
      const distance = (ax + t * dx) ** 2 + (ay + t * dy) ** 2
      if (distance < best) { best = distance; selected = index }
    }
  })
  return selected
}

export function selectedSegmentIndex(route: ScenarioRoute, selected: { kind: string; index: number } | null): number | null {
  const count = (route.alignment?.anchors.length ?? route.geometry.coordinates.length) - 1
  if (!selected || selected.kind === 'station' || count <= 0) return null
  const index = selected.kind === 'vertex' ? Math.min(selected.index, count - 1) : selected.index
  return Number.isInteger(index) && index >= 0 && index < count ? index : null
}
