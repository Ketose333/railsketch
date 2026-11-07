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
/** 급한 꺾임을 잘라 낼 때 안내선에서 벗어나도 되는 최대 거리(m). */
export const MAX_CORNER_CUT_METRES = 120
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

type Curve = { start: XY; corner: XY; end: XY; turn: number }
/** pieces: 구간을 대신할 조각들. curves: 넣은 원곡선 수(S자는 둘로 셈). sCurves: S자로 합친 수. tight: 최소 반경을 지키지 못한 꺾임 수. */
export type CurveFit = { pieces: SegmentPiece[]; curves: number; sCurves: number; tight: number; /** 안내선 단순화 허용오차(m). 기본보다 크면 그만큼 모서리를 잘라 냈다. */ cut: number }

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
export function fitCurvesToGuide(guide: Coordinate[], minRadius: number = DEFAULT_MIN_CURVE_RADIUS, tolerance: number = GUIDE_TOLERANCE_METRES): CurveFit {
  if (guide.length < 2) throw Error('도로 안내선이 너무 짧습니다.')
  // 최소 반경을 넣을 수 없는 급한 꺾임이 있으면 안내선을 더 크게 단순화해 모서리를 잘라 낸다(실제 지하철처럼 교차로 모서리 아래를 지남).
  // 도로에서 벗어나는 폭은 MAX_CORNER_CUT_METRES 까지만 허용하고, 그래도 남으면 가장 적게 남는 결과를 쓴다.
  let best = fitAtTolerance(guide, minRadius, tolerance)
  for (let cut = tolerance * 1.5; best.tight && cut <= MAX_CORNER_CUT_METRES; cut *= 1.5) {
    const next = fitAtTolerance(guide, minRadius, cut)
    if (next.tight < best.tight) best = next
  }
  return best
}

function fitAtTolerance(guide: Coordinate[], minRadius: number, tolerance: number): CurveFit {
  const b = guide[guide.length - 1]
  const { to, from } = plane(guide[0])
  const polygon = tangentPolygon(guide.map(to), tolerance)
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
  return { pieces, curves: curves.length, sCurves, tight, cut: tolerance }
}

/** 선택 구간을 도로 안내선에 맞춘 곡선으로 바꾼다. 안내선 양끝은 그 구간의 앵커로 맞춘다. */
export function applyRoadCurves(route: ScenarioRoute, index: number, guide: Coordinate[]): { route: ScenarioRoute; fit: CurveFit; moved: StationMoves } {
  const alignment = routeAlignment(route)
  const a = alignment.anchors[index], b = alignment.anchors[index + 1]
  if (!a || !b) throw Error('구간을 다시 선택해 주세요.')
  const anchored: Coordinate[] = [[a[0], a[1]], ...guide.slice(1, -1), [b[0], b[1]]]
  const fit = fitCurvesToGuide(anchored, routeMinCurveRadius(route))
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
  return `도로를 따라 ${shape}. 손잡이로 다듬을 수 있습니다.${cut}${stations}${tight} 참고 형상이며 설계 적합 인증이 아닙니다.`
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
 * 실패한 구간은 꺾은선 그대로 두고 failed 로 센다.
 */
export function convertSectionRoadPaths<T extends SectionLike>(section: T, minRadius: number): { section: T; converted: number; failed: number } {
  const paths = section.alignment?.paths
  if (!paths?.some(path => path)) return { section, converted: 0, failed: 0 }
  let current = section as unknown as ScenarioRoute, converted = 0, failed = 0
  for (let index = paths.length - 1; index >= 0; index--) {
    const path = paths[index]
    if (!path) continue
    try {
      current = replaceSegment(current, index, fitCurvesToGuide(path, minRadius).pieces)
      converted++
    } catch { failed++ }
  }
  return { section: current as unknown as T, converted, failed }
}
