import { replaceSegment, routeAlignment, type SegmentPiece } from './alignment'
import type { Coordinate, RouteAlignment, ScenarioRoute } from '../types'

/**
 * 도로에 맞춘 곡선(#114). 도로 경로는 안내선으로만 쓰고, 결과는 손잡이로 고칠 수 있는 직선·2차 곡선·S자(3차) 구간이다.
 * 설계: docs/audit/road-curve-114.md 3.1~3.3.
 */

/** 노선 최소 곡선 반경 기본값(m). 「철도의 건설기준에 관한 규정」 제6조: 전기동차전용선은 설계속도와 관계없이 250m. */
export const DEFAULT_MIN_CURVE_RADIUS = 250
export const MIN_CURVE_RADIUS_RANGE = [100, 5000] as const
/** 안내선에서 꺾임점을 뽑을 때의 단순화 허용오차(m). */
export const GUIDE_TOLERANCE_METRES = 20
/** 꺾임점에서 곡선이 벗어나도 되는 거리(m). 작은 꺾임은 이 안에서 큰 반경을 쓴다. */
const CORNER_DEVIATION_METRES = 25
/** 급한 꺾임을 잘라 내거나 끝에서 이웃 구간과 접선을 맞출 때 안내선에서 벗어나도 되는 최대 거리(m). #118 실측으로 120→180. */
export const MAX_CORNER_CUT_METRES = 180
const MIN_DEFLECTION = 1 * Math.PI / 180
const MIN_PIECE_METRES = 0.5
const METRES_PER_DEGREE = 6371000 * Math.PI / 180

export const routeMinCurveRadius = (route: Pick<ScenarioRoute, 'minCurveRadius'>) => route.minCurveRadius ?? DEFAULT_MIN_CURVE_RADIUS
/** 반경 비교의 상대 허용오차. 맞출 때와 잴 때의 평면 근사 원점·부동소수점 차이로 기준 바로 아래로 재지는 것을 경고하지 않는다(#114 리뷰 P2). */
const RADIUS_TOLERANCE = 0.005
/** 곡선 반경이 노선 기준보다 급한가. 경고·속성 표시·S자 합치기가 같은 판정을 쓴다. */
export const isBelowMinRadius = (radius: number, minRadius: number) => radius < minRadius * (1 - RADIUS_TOLERANCE)
/** 이보다 크게 꺾이는(거의 되돌아가는) 꺾임에는 곡선을 넣지 않는다(첨점 방지). */
const MAX_DEFLECTION = 170 * Math.PI / 180
export const isMinCurveRadius = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= MIN_CURVE_RADIUS_RANGE[0] && value <= MIN_CURVE_RADIUS_RANGE[1]

type XY = [number, number]
/** 작은 범위의 평면 근사(구간 첫 점 기준). */
function plane(origin: Coordinate) {
  const k = Math.cos(origin[1] * Math.PI / 180) * METRES_PER_DEGREE
  return {
    to: (point: Coordinate): XY => [(point[0] - origin[0]) * k, (point[1] - origin[1]) * METRES_PER_DEGREE],
    from: (point: XY): Coordinate => [origin[0] + point[0] / k, origin[1] + point[1] / METRES_PER_DEGREE],
  }
}
const sub = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]]
const add = (a: XY, b: XY): XY => [a[0] + b[0], a[1] + b[1]]
const scale = (a: XY, s: number): XY => [a[0] * s, a[1] * s]
const length = (a: XY) => Math.hypot(a[0], a[1])
const unit = (a: XY): XY => { const n = length(a); return n ? [a[0] / n, a[1] / n] : [0, 0] }
const cross = (a: XY, b: XY) => a[0] * b[1] - a[1] * b[0]
const dot = (a: XY, b: XY) => a[0] * b[0] + a[1] * b[1]
const turnAngle = (before: XY, after: XY) => Math.atan2(cross(before, after), before[0] * after[0] + before[1] * after[1])

function simplify(points: XY[], tolerance: number): XY[] {
  if (points.length <= 2) return points
  const keep = new Array(points.length).fill(false)
  keep[0] = keep[points.length - 1] = true
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [from, to] = stack.pop()!
    const chord = sub(points[to], points[from]), chordLength = length(chord)
    let worst = -1, distance = 0
    for (let i = from + 1; i < to; i++) {
      const offset = sub(points[i], points[from])
      const d = chordLength ? Math.abs(cross(chord, offset)) / chordLength : length(offset)
      if (d > distance) { distance = d; worst = i }
    }
    if (worst >= 0 && distance > tolerance) { keep[worst] = true; stack.push([from, worst], [worst, to]) }
  }
  return points.filter((_, i) => keep[i])
}

/**
 * 안내선 → 접선 다각형. 안내선 양끝(앵커)과 그 다음 점(도로 투영점) 사이의 연결선은 버리고,
 * 도로 부분을 단순화한 꺾임점만 앵커 사이에 둔다(앵커에서 도로로 수직으로 붙는 꺾임을 만들지 않음).
 */
function tangentPolygon(guide: XY[], tolerance: number): XY[] {
  const road = guide.length > 2 ? guide.slice(1, -1) : []
  const corners = road.length > 2 ? simplify(road, tolerance).slice(1, -1) : []
  const polygon: XY[] = [guide[0]]
  for (const point of [...corners, guide[guide.length - 1]]) if (length(sub(point, polygon[polygon.length - 1])) > MIN_PIECE_METRES) polygon.push(point)
  if (polygon.length === 1) polygon.push(guide[guide.length - 1])
  // 거의 일직선인 꺾임점은 버린다.
  for (let i = polygon.length - 2; i >= 1; i--) {
    if (Math.abs(turnAngle(unit(sub(polygon[i], polygon[i - 1])), unit(sub(polygon[i + 1], polygon[i])))) < MIN_DEFLECTION) polygon.splice(i, 1)
  }
  return polygon
}

/** 점에서 선분까지 거리. */
function distanceToSegment(point: XY, a: XY, b: XY): number {
  const ab = sub(b, a), span = dot(ab, ab)
  const t = span ? Math.max(0, Math.min(1, dot(sub(point, a), ab) / span)) : 0
  return length(sub(point, add(a, scale(ab, t))))
}
/** 이웃과 맞출 때 합류 꺾임점에서 허용하는 최대 꺾임. 이보다 크면 곡선이 너무 급해진다. */
const MAX_MERGE_TURN = 120 * Math.PI / 180

/**
 * 앞 구간의 끝 접선(direction)으로 앵커를 떠나도록 접선 다각형 첫머리를 고친다(#118). 맞추면 다각형을 바꾸고 true, 못 맞추면 다각형을 그대로 두고 false.
 * 1) 앵커에서 접선 방향으로 뻗은 반직선이 뒤 다리(Pj→Pj+1, j≥1) 연장선과 만나는 점 V 로 P1…Pj 를 대신한다(다리 순서상 처음 맞는 것).
 *    곡선이 앵커에서 접선으로 시작해 그 다리에 붙는다. 건너뛴 꺾임점은 새 선에서 maxCut 안이어야 한다.
 *    다각형이 [A, B] 이고 B 의 도착 방향(farDirection)을 지켜야 하면, 그 방향의 B 쪽 반직선과의 교점을 꼭짓점으로 쓴다.
 * 2) 그런 점이 없으면 첫 다리(A→P1)로 돌아가는 짧은 반대 곡선을 넣는다(꼭짓점 하나 + 합류점, 공간이 모자라면 P1 에서 합류).
 *    다만 P1 이 방향을 지켜야 할 반대쪽 앵커이면 그 앵커에서 합류하지 않는다.
 * 새 꺾임점은 원래 안내선 다각형(reference)에서 maxCut 안이어야 한다. 접선과 남은 선이 크게 벌어져 이을 수 없으면 false.
 */
function alignStart(polygon: XY[], direction: XY, minRadius: number, maxCut: number, reference: XY[], farDirection: XY | null = null): boolean {
  const a = polygon[0]
  const near = (point: XY) => reference.slice(1).some((next, i) => distanceToSegment(point, reference[i], next) <= maxCut)
  if (Math.abs(turnAngle(direction, unit(sub(polygon[1], a)))) < MIN_DEFLECTION) return true
  for (let j = 1; j + 1 < polygon.length; j++) {
    const p = polygon[j], q = polygon[j + 1], leg = sub(q, p), legLength = length(leg), e = unit(leg)
    const denominator = cross(direction, e)
    if (legLength <= MIN_PIECE_METRES || Math.abs(denominator) < 1e-9) continue
    const offset = sub(p, a)
    const s = cross(offset, e) / denominator, u = cross(offset, direction) / denominator
    if (!(s > MIN_PIECE_METRES) || u > legLength + MIN_PIECE_METRES || Math.abs(turnAngle(direction, e)) > MAX_MERGE_TURN) continue
    const v = add(a, scale(direction, s))
    const skipped = polygon.slice(1, j + 1)
    if (!near(v) || skipped.some(point => Math.min(distanceToSegment(point, a, v), distanceToSegment(point, v, q)) > maxCut)) continue
    // 방향을 지켜야 할 반대쪽 앵커에 교점이 겹치면 그 앵커의 접선이 사라지므로 쓰지 않는다(#118 재검토 P1).
    if (farDirection && j + 1 === polygon.length - 1 && length(sub(q, v)) <= MIN_PIECE_METRES) continue
    // 교점이 다음 점과 겹치면(접선이 곧장 그 점을 향함) 꺾임점 없이 잇는다.
    polygon.splice(1, j, ...(length(sub(q, v)) <= MIN_PIECE_METRES ? [] : [v]))
    return true
  }
  const protectFar = polygon.length === 2 && !!farDirection
  if (protectFar) {
    // [A, B] 에서 B 의 도착 방향을 지킨다: A 의 접선 반직선과 B 로 들어오는 반직선의 교점 하나에 곡선을 넣는다.
    const far = farDirection!, end = polygon[1], denominator = cross(direction, far)
    if (Math.abs(denominator) > 1e-9) {
      const offset = sub(end, a)
      const s = cross(offset, far) / denominator, t = cross(offset, direction) / denominator
      const v = add(a, scale(direction, s))
      if (s > MIN_PIECE_METRES && t < -MIN_PIECE_METRES && Math.abs(turnAngle(direction, far)) <= MAX_MERGE_TURN && near(v)) {
        polygon.splice(1, 0, v)
        return true
      }
    }
  }
  // 2) 첫 다리(A→P1)로 돌아가는 짧은 반대 곡선: 꼭짓점 V1 = A + 접선·L, 합류점 V2 = A + 첫 다리 방향·2L·cosθ(이등변).
  //    L 은 V1 꺾임(2θ)에 최소 반경 곡선이 들어가는 길이(도로에서 maxCut 까지). 합류 뒤 남는 다리에 V2 곡선이 들어갈 공간이 없으면 P1 에서 합류한다.
  const chord = sub(polygon[1], a), distance = length(chord), first = unit(chord)
  const theta = Math.abs(turnAngle(direction, first)), cos = Math.cos(theta)
  if (2 * theta > MAX_MERGE_TURN || distance <= MIN_PIECE_METRES) return false
  // 최소 반경을 넣으면 도로에서 maxCut 넘게 벗어나는 경우 maxCut 까지만 벗어나도록 줄인다(반경이 기준보다 작아지고 tight 로 세어짐).
  let lead = Math.min(2 * (minRadius / cos) * Math.tan(theta) * (1 + RADIUS_TOLERANCE), maxCut / Math.sin(theta))
  const rejoin = 2 * lead * cos
  // 합류점 V2(꺾임 θ)의 곡선 접선 길이. 남는 다리는 P1 곡선과 반씩 나누므로 두 배가 필요하다.
  const rejoinTangent = (minRadius / Math.cos(theta / 2)) * Math.tan(theta / 2)
  const atP1 = distance - rejoin < 2 * rejoinTangent
  if (atP1 && protectFar) return false
  if (atP1) lead = distance / (2 * cos)
  const apex = add(a, scale(direction, lead))
  if (!near(apex)) return false
  polygon.splice(1, 0, apex, ...(atP1 ? [] : [add(a, scale(first, rejoin))]))
  return true
}

/** 이웃 구간 접선. before: 앞 구간의 끝 접선이 시작하는 점(앵커 A 로 향함), after: 다음 구간의 첫 접선이 향하는 점(앵커 B 에서 출발). */
export type EndTangents = { before?: Coordinate | null; after?: Coordinate | null }
type FitOptions = EndTangents & { /** 모서리 자르기 상한(m). 진단용. */ maxCut?: number }

type Curve = { start: XY; corner: XY; end: XY; turn: number }
/**
 * pieces: 구간을 대신할 조각들. curves: 넣은 원곡선 수(S자는 둘로 셈). sCurves: S자로 합친 수. tight: 최소 반경을 지키지 못한 꺾임 수.
 * unmatched: 이웃 구간과 접선을 맞추지 못한 끝(0~2).
 */
export type CurveFit = { pieces: SegmentPiece[]; curves: number; sCurves: number; tight: number; /** 안내선 단순화 허용오차(m). 기본보다 크면 그만큼 모서리를 잘라 냈다. */ cut: number; unmatched: number }

/** 두 곡선 자리(첫 곡선 시작 ~ 둘째 곡선 끝)를 잇는 S자 3차 곡선 중 최소 반경이 가장 큰 것. 양끝 접선 방향은 두 곡선과 같다. */
function bestSCurve(first: Curve, second: Curve): { controls: [XY, XY]; radius: number } {
  const start = first.start, end = second.end
  const out = unit(sub(first.corner, first.start)), back = unit(sub(second.corner, second.end))
  const span = length(sub(end, start))
  let best: { controls: [XY, XY]; radius: number } = { controls: [start, end], radius: 0 }
  for (let k = 0.15; k <= 0.6001; k += 0.01) {
    const controls: [XY, XY] = [add(start, scale(out, span * k)), add(end, scale(back, span * k))]
    const radius = bezierMinRadius([start, controls[0], controls[1], end]).radius
    if (radius > best.radius) best = { controls, radius }
  }
  return best
}

/**
 * 안내선(앵커 A … 도로 … 앵커 B)에 맞춘 조각들. 각 꺾임점에 반경 R(최소 반경 이상, 양옆 직선이 허락하는 만큼)의 곡선을 넣고,
 * 사이 직선 없이 반대로 휘는 곡선 둘은 S자 하나로 합친다. 최소 반경을 넣을 수 없는 꺾임은 가능한 최대 반경으로 넣고 tight 로 센다.
 */
export function fitCurvesToGuide(guide: Coordinate[], minRadius: number = DEFAULT_MIN_CURVE_RADIUS, options: FitOptions = {}): CurveFit {
  if (guide.length < 2) throw Error('도로 안내선이 너무 짧습니다.')
  const maxCut = options.maxCut ?? MAX_CORNER_CUT_METRES
  // 최소 반경을 넣을 수 없는 급한 꺾임이 있으면 안내선을 더 크게 단순화해 모서리를 잘라 낸다(실제 지하철처럼 교차로 모서리 아래를 지남).
  // 도로에서 벗어나는 폭은 maxCut 까지만 허용하고, 그래도 남으면 가장 적게 남는 결과를 쓴다.
  let best = fitAtTolerance(guide, minRadius, GUIDE_TOLERANCE_METRES, options, maxCut)
  // 이웃과 맞추지 못한 끝(꺾임)이 반경 미달 곡선보다 나쁘므로 (unmatched, tight) 순으로 고른다(#118 리뷰 P2).
  const better = (x: CurveFit, y: CurveFit) => x.unmatched !== y.unmatched ? x.unmatched < y.unmatched : x.tight < y.tight
  for (let cut = GUIDE_TOLERANCE_METRES * 1.5; (best.tight || best.unmatched) && cut <= maxCut; cut *= 1.5) {
    const next = fitAtTolerance(guide, minRadius, cut, options, maxCut)
    if (better(next, best)) best = next
  }
  return best
}

function fitAtTolerance(guide: Coordinate[], minRadius: number, tolerance: number, ends: EndTangents, maxCut: number): CurveFit {
  const b = guide[guide.length - 1]
  const { to, from } = plane(guide[0])
  const polygon = tangentPolygon(guide.map(to), tolerance)
  // 이웃 구간과 접선 맞추기(#118): 앞 구간 끝 접선으로 A 를 떠나고, 다음 구간 첫 접선으로 B 에 닿는다.
  let unmatched = 0
  const reference = polygon.slice()
  const startDirection = ends.before ? unit(sub(polygon[0], to(ends.before))) : null
  const hasStart = !!startDirection && length(startDirection) > 0
  const startMatched = hasStart && alignStart(polygon, startDirection!, minRadius, maxCut, reference)
  if (hasStart && !startMatched) unmatched++
  const endDirection = ends.after ? unit(sub(polygon[polygon.length - 1], to(ends.after))) : null
  if (endDirection && length(endDirection)) {
    // 뒤집은 다각형에서 맞춘다. 시작을 맞췄으면 A 에 도착하는 방향(뒤집은 쪽에서 -접선)을 지킨다.
    const reversed = polygon.slice().reverse()
    const aligned = alignStart(reversed, endDirection, minRadius, maxCut, reference, startMatched ? scale(startDirection!, -1) : null)
    const restored = reversed.slice().reverse()
    // 끝을 맞춘 결과가 이미 맞춘 시작 접선을 바꾸면 쓰지 않고 맞추지 못한 끝으로 센다(어떤 경로로도 시작이 조용히 꺾이지 않게).
    const keepsStart = !startMatched || Math.abs(turnAngle(startDirection!, unit(sub(restored[1], restored[0])))) < MIN_DEFLECTION
    if (aligned && keepsStart) polygon.splice(0, polygon.length, ...restored)
    else unmatched++
  }
  const legs = polygon.slice(1).map((point, i) => length(sub(point, polygon[i])))
  const curves: Curve[] = []
  let tight = 0
  for (let i = 1; i < polygon.length - 1; i++) {
    const before = unit(sub(polygon[i], polygon[i - 1])), after = unit(sub(polygon[i + 1], polygon[i]))
    const deflection = Math.abs(turnAngle(before, after))
    const half = Math.tan(deflection / 2)
    if (!(half > 0) || !Number.isFinite(half)) continue
    if (deflection > MAX_DEFLECTION) { tight++; continue }
    // 양옆 직선: 끝 다리는 통째로, 안쪽 다리는 이웃 곡선과 반씩 나눈다.
    const left = i - 1 === 0 ? legs[i - 1] : legs[i - 1] / 2
    const right = i + 1 === polygon.length - 1 ? legs[i] : legs[i] / 2
    const fit = Math.min(left, right) / half
    const gentle = CORNER_DEVIATION_METRES / (1 / Math.cos(deflection / 2) - 1)
    // 꺾임점을 제어점으로 둔 대칭 2차 곡선의 최소 반경은 같은 접선 길이 원곡선 반경 R 의 cos(Δ/2) 배다(꼭짓점).
    const required = minRadius / Math.cos(deflection / 2) * (1 + RADIUS_TOLERANCE)
    const radius = Math.min(fit, Math.max(required, gentle))
    if (fit < required) tight++
    const tangent = radius * half
    curves.push({ start: sub(polygon[i], scale(before, tangent)), corner: polygon[i], end: add(polygon[i], scale(after, tangent)), turn: Math.sign(cross(before, after)) })
  }
  const finish = polygon[polygon.length - 1]
  const atFinish = (point: XY) => length(sub(finish, point)) <= MIN_PIECE_METRES
  const endOf = (point: XY): Coordinate => atFinish(point) ? [b[0], b[1]] : from(point)
  const pieces: SegmentPiece[] = []
  let cursor: XY = polygon[0], sCurves = 0
  for (let i = 0; i < curves.length; i++) {
    const curve = curves[i]
    if (length(sub(curve.start, cursor)) > MIN_PIECE_METRES) pieces.push({ end: from(curve.start), control: null, cubic: null })
    const next = curves[i + 1]
    // 반대로 휘는 두 곡선 사이에 직선이 남지 않으면 S자(3차) 하나로 합친다. 양끝 접선은 그대로 두고, 손잡이 길이는 반경이 가장 커지게 고른다.
    // 합친 S자가 최소 반경을 지키지 못하면 두 곡선 그대로 둔다.
    const s = next && next.turn === -curve.turn && length(sub(next.start, curve.end)) <= MIN_PIECE_METRES ? bestSCurve(curve, next) : null
    if (next && s && !isBelowMinRadius(s.radius, minRadius)) {
      const [c1, c2] = s.controls
      pieces.push({ end: endOf(next.end), control: null, cubic: [from(c1), from(c2)] })
      cursor = next.end; sCurves++; i++
      continue
    }
    pieces.push({ end: endOf(curve.end), control: from(curve.corner), cubic: null })
    cursor = curve.end
  }
  if (!pieces.length || !atFinish(cursor)) pieces.push({ end: [b[0], b[1]], control: null, cubic: null })
  return { pieces, curves: curves.length, sCurves, tight, cut: tolerance, unmatched }
}

/**
 * 구간 index 양옆 구간의 접선(#118). 앞 구간은 끝 접선이 시작하는 점(S자 둘째 손잡이·곡선 제어점·직선 시작 앵커),
 * 다음 구간은 첫 접선이 향하는 점. 노선 끝이거나 이웃이 도로 꺾은선(paths)이면 맞추지 않는다.
 */
export function neighbourTangents(alignment: RouteAlignment, index: number): EndTangents {
  const point = (segment: number, end: 'start' | 'end'): Coordinate | null => {
    if (segment < 0 || segment >= alignment.controls.length || alignment.paths?.[segment]) return null
    const cubic = alignment.cubicControls?.[segment], control = alignment.controls[segment]
    if (cubic) return end === 'end' ? cubic[1] : cubic[0]
    if (control) return control
    return end === 'end' ? alignment.anchors[segment] : alignment.anchors[segment + 1]
  }
  return { before: point(index - 1, 'end'), after: point(index + 1, 'start') }
}

/** 선택 구간을 도로 안내선에 맞춘 곡선으로 바꾼다. 안내선 양끝은 그 구간의 앵커로 맞추고, 끝에서는 이웃 구간과 접선을 맞춘다(#118). */
export function applyRoadCurves(route: ScenarioRoute, index: number, guide: Coordinate[]): { route: ScenarioRoute; fit: CurveFit; moved: StationMoves } {
  const alignment = routeAlignment(route)
  const a = alignment.anchors[index], b = alignment.anchors[index + 1]
  if (!a || !b) throw Error('구간을 다시 선택해 주세요.')
  const anchored: Coordinate[] = [[a[0], a[1]], ...guide.slice(1, -1), [b[0], b[1]]]
  const fit = fitCurvesToGuide(anchored, routeMinCurveRadius(route), neighbourTangents(alignment, index))
  const next = replaceSegment(route, index, fit.pieces)
  return { route: next, fit, moved: stationMoves(route, next) }
}

/** 새 선형으로 옮겨진 역(1m 넘게) 수와 최대 이동 거리(m). */
export type StationMoves = { count: number; maxMetres: number }
export function stationMoves(before: Pick<ScenarioRoute, 'stations'>, after: Pick<ScenarioRoute, 'stations'>): StationMoves {
  let count = 0, maxMetres = 0
  for (const station of after.stations) {
    const old = before.stations.find(item => item.id === station.id)
    if (!old) continue
    const { to } = plane(old.coordinate)
    const metres = length(to(station.coordinate))
    if (metres > 1) { count++; maxMetres = Math.max(maxMetres, metres) }
  }
  return { count, maxMetres }
}

/** 적용 결과 안내 문구. */
export function roadCurveMessage(fit: CurveFit, minRadius: number, moved: StationMoves = { count: 0, maxMetres: 0 }): string {
  const shapes = fit.curves - fit.sCurves
  const shape = fit.curves ? `곡선 ${shapes}개${fit.sCurves ? `(그중 S자 ${fit.sCurves}개)` : ''}를 넣었습니다` : '도로가 거의 곧아 직선으로 두었습니다'
  const cut = fit.cut > GUIDE_TOLERANCE_METRES ? ` 최소 반경을 지키려고 도로에서 최대 ${Math.round(fit.cut)}m까지 벗어나도록 모서리를 잘라 냈습니다.` : ''
  const stations = moved.count ? ` 역 ${moved.count}개가 새 선 위로 최대 약 ${Math.round(moved.maxMetres)}m 옮겨졌습니다.` : ''
  const tight = fit.tight ? ` 꺾임이 급한 ${fit.tight}곳은 최소 반경 ${minRadius}m를 지키지 못했습니다(검토 결과 참고).` : ''
  const unmatched = fit.unmatched ? ` 끝 ${fit.unmatched}곳은 이웃 구간과 방향이 크게 달라 매끄럽게 잇지 못했습니다.` : ''
  return `도로를 따라 ${shape}. 손잡이로 다듬을 수 있습니다.${cut}${stations}${tight}${unmatched} 참고 형상이며 설계 적합 인증이 아닙니다.`
}

/** 평면 2차(점 3개)·3차(점 4개) 베지어의 최소 곡률반경과 그 위치. 곧으면 Infinity. */
function bezierMinRadius(points: XY[]): { radius: number; at: XY } {
  const derivatives = (t: number): [XY, XY, XY] => {
    const u = 1 - t
    if (points.length === 4) {
      const [p0, p1, p2, p3] = points
      const point = add(add(scale(p0, u * u * u), scale(p1, 3 * u * u * t)), add(scale(p2, 3 * u * t * t), scale(p3, t * t * t)))
      const d1 = add(add(scale(sub(p1, p0), 3 * u * u), scale(sub(p2, p1), 6 * u * t)), scale(sub(p3, p2), 3 * t * t))
      const d2 = add(scale(add(sub(p2, scale(p1, 2)), p0), 6 * u), scale(add(sub(p3, scale(p2, 2)), p1), 6 * t))
      return [point, d1, d2]
    }
    const [p0, p1, p2] = points
    const point = add(add(scale(p0, u * u), scale(p1, 2 * u * t)), scale(p2, t * t))
    const d1 = add(scale(sub(p1, p0), 2 * u), scale(sub(p2, p1), 2 * t))
    return [point, d1, scale(add(sub(p2, scale(p1, 2)), p0), 2)]
  }
  let best = { radius: Infinity, at: points[0] }
  const steps = 128
  for (let s = 0; s <= steps; s++) {
    const [point, d1, d2] = derivatives(s / steps)
    const speed = length(d1)
    const curvature = speed > 1e-9 ? Math.abs(cross(d1, d2)) / speed ** 3 : 0
    const radius = curvature > 1e-12 ? 1 / curvature : Infinity
    if (radius < best.radius) best = { radius, at: point }
  }
  return best
}

/** 곡선·S자 구간의 최소 곡률반경(m)과 그 위치. 직선·도로 꺾은선 구간은 null. */
export function segmentMinRadius(alignment: RouteAlignment, index: number): { radius: number; at: Coordinate } | null {
  const control = alignment.controls[index], cubic = alignment.cubicControls?.[index] ?? null
  if (!control && !cubic) return null
  const a = alignment.anchors[index], b = alignment.anchors[index + 1]
  const { to, from } = plane(a)
  const best = bezierMinRadius(cubic ? [to(a), to(cubic[0]), to(cubic[1]), to(b)] : [to(a), to(control!), to(b)])
  return Number.isFinite(best.radius) ? { radius: best.radius, at: from(best.at) } : null
}

type SectionLike = Pick<ScenarioRoute, 'geometry' | 'stations' | 'alignment'>
/**
 * 기존 파일의 도로 참고 꺾은선(alignment.paths) 구간을 곡선으로 바꾼다(#114 3.3). 뒤 구간부터 바꿔 구간 번호가 흔들리지 않게 한다.
 * 실패한 구간은 꺾은선 그대로 두고 failed 로 센다. unmatched: 이웃 구간과 접선을 맞추지 못한 끝 수(#118).
 */
export function convertSectionRoadPaths<T extends SectionLike>(section: T, minRadius: number): { section: T; converted: number; failed: number; unmatched: number } {
  const paths = section.alignment?.paths
  if (!paths?.some(path => path)) return { section, converted: 0, failed: 0, unmatched: 0 }
  let current = section as unknown as ScenarioRoute, converted = 0, failed = 0, unmatched = 0
  for (let index = paths.length - 1; index >= 0; index--) {
    const path = paths[index]
    if (!path) continue
    try {
      // 뒤 구간부터 바꾸므로 다음 구간은 이미 곡선이다. 앞 구간이 아직 꺾은선이면 그쪽은 맞추지 않는다.
      const fit = fitCurvesToGuide(path, minRadius, neighbourTangents(routeAlignment(current), index))
      current = replaceSegment(current, index, fit.pieces)
      converted++; unmatched += fit.unmatched
    } catch { failed++ }
  }
  return { section: current as unknown as T, converted, failed, unmatched }
}
