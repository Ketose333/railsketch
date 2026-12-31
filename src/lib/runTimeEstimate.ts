import type { Coordinate, ScenarioRoute } from '../types'
import { routeAlignment } from './alignment'
import { measureSegment, planarDistance, pointOnMeasured, type MeasuredSegment } from './stationAlong'

/**
 * 선형과 차량 성능으로 역간 주행시간(정차 제외)을 추정한다.
 * 포항 메트로(https://pmetro.0ver.me/)의 26-runtime.js 를 제작자 허락을 받아 옮겼다. 달라진 점은 docs/audit/run-time-estimate.md 참고.
 * 입력을 돕는 제안값이며 열차 성능 모의시험(TPS)이나 실제 운행 기록이 아니다. 기울기·차량 길이·신호는 반영하지 않는다.
 */
export type TrainPreset = { id: string; label: string; maxSpeedKmh: number; /** km/h/s */ acceleration: number; /** km/h/s */ deceleration: number; /** 이 속도(km/h)부터 가속이 속도에 반비례해 줄어든다. */ constantAccelerationKmh: number }
export const TRAIN_PRESETS: readonly TrainPreset[] = [
  { id: 'heavy', label: '중전철', maxSpeedKmh: 80, acceleration: 3, deceleration: 3.5, constantAccelerationKmh: 40 },
  { id: 'light', label: '경전철', maxSpeedKmh: 70, acceleration: 3.5, deceleration: 3.5, constantAccelerationKmh: 35 },
  { id: 'express', label: '광역급행', maxSpeedKmh: 180, acceleration: 2.5, deceleration: 2.9, constantAccelerationKmh: 70 },
]
/** 캔트와 캔트 부족량의 합(mm). V=√(R·C/11.8) */
export const CANT_TOTAL_MM = 230
export const TIME_MARGIN = 1.08
const STEP_METRES = 10, CURVE_STEP_METRES = 5, RADIUS_ARM_METRES = 25, MAX_ROUTE_METRES = 1_000_000

export type SegmentEstimate = { forwardSeconds: number; reverseSeconds: number }

/** 저장용 샘플 선은 2m 오차로 성겨서 반경을 재면 실제보다 급하게 나온다. 곡선은 원식에서 촘촘히 다시 뽑는다. */
function denseSegments(route: ScenarioRoute): MeasuredSegment[] {
  const { anchors, controls, cubicControls, paths } = routeAlignment(route)
  let budget = MAX_ROUTE_METRES
  return controls.map((control, index) => {
    const path = paths?.[index], cubic = cubicControls?.[index]
    const nodes: Coordinate[] = path ?? [anchors[index], ...(cubic ?? (control ? [control] : [])), anchors[index + 1]]
    const spans = nodes.slice(1).map((point, i) => planarDistance(nodes[i], point))
    budget -= spans.reduce((sum, span) => sum + span, 0)
    if (budget < 0) throw Error('노선이 너무 길어 주행시간을 계산할 수 없습니다.')
    if (path || nodes.length === 2) return measureSegment(nodes)
    const degree = nodes.length - 1, steps = Math.max(1, Math.ceil(degree * Math.max(...spans) / CURVE_STEP_METRES))
    return measureSegment(Array.from({ length: steps + 1 }, (_, step) => {
      const t = step / steps, u = 1 - t
      const weights = degree === 2 ? [u * u, 2 * u * t, t * t] : [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]
      return [0, 1].map(axis => nodes.reduce((sum, node, i) => sum + node[axis] * weights[i], 0)) as Coordinate
    }))
  })
}
/** 거리(m)로 선 위의 점을 찾는다. 묻는 거리는 대체로 커지므로 이분 탐색으로 충분하다. */
function locator(segments: MeasuredSegment[]): (distance: number) => Coordinate {
  const points: Coordinate[] = [], distances: number[] = []
  let total = 0
  for (const segment of segments) segment.points.forEach((point, i) => {
    if (i) total += segment.lengths[i - 1]
    if (!points.length || total > distances[distances.length - 1]) { points.push(point); distances.push(total) }
  })
  return distance => {
    let low = 0, high = distances.length - 1
    while (high - low > 1) { const middle = (low + high) >> 1; if (distances[middle] <= distance) low = middle; else high = middle }
    return pointOnMeasured({ points: [points[low], points[high]], lengths: [distances[high] - distances[low]], total: distances[high] - distances[low] }, (distance - distances[low]) / (distances[high] - distances[low]))
  }
}
/** 세 점을 지나는 원의 반경(m). 곧으면 Infinity. */
function radiusThrough(a: Coordinate, b: Coordinate, c: Coordinate): number {
  const scale = Math.cos(b[1] * Math.PI / 180), ab = planarDistance(a, b), bc = planarDistance(b, c), ac = planarDistance(a, c)
  const metres = 6371000 * Math.PI / 180
  const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * scale * metres * metres / 2
  return area < 0.01 ? Infinity : ab * bc * ac / 4 / area
}
/** 정지에서 정지까지 달린 누적 시간(초). limits 는 같은 간격 지점의 제한속도(m/s). */
function cumulativeTimes(limits: number[], step: number, train: TrainPreset): number[] {
  const speeds = limits.slice(), last = speeds.length - 1
  speeds[0] = speeds[last] = 0
  for (let i = 1; i <= last; i++) {
    const before = speeds[i - 1], acceleration = train.acceleration / 3.6 * Math.min(1, train.constantAccelerationKmh / 3.6 / Math.max(before, 0.1))
    speeds[i] = Math.min(speeds[i], Math.sqrt(before * before + 2 * acceleration * step))
  }
  for (let i = last - 1; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * train.deceleration / 3.6 * step))
  const times = [0]
  for (let i = 1; i <= last; i++) times.push(times[i - 1] + 2 * step / Math.max(0.2, speeds[i] + speeds[i - 1]))
  return times
}
const seconds = (raw: number) => Math.max(1, Math.ceil(raw * TIME_MARGIN - 1e-6))

/**
 * 정차역 순서의 역간 주행시간. 통과역에서는 서지 않고 지나는 시각으로 나눈다.
 * 선 위에 없거나 순서가 어긋난 역이 낀 정차 구간은 null 이다(0이나 직선거리로 대신하지 않는다).
 */
export function estimateRunTimes(route: ScenarioRoute, stopStationIds: readonly string[], train: TrainPreset): (SegmentEstimate | null)[] {
  const result: (SegmentEstimate | null)[] = Array.from({ length: Math.max(0, route.stations.length - 1) }, () => null)
  const segments = denseSegments(route)
  if (!segments.length || result.length === 0) return result
  const starts = [0]
  for (const segment of segments) starts.push(starts[starts.length - 1] + segment.total)
  const at = locator(segments), stops = new Set(stopStationIds)
  const positions = route.stations.map(({ along }) => along && segments[along.segment] ? starts[along.segment] + segments[along.segment].total * along.t : null)
  let from = 0
  for (let to = 1; to < positions.length; to++) {
    if (to < positions.length - 1 && !stops.has(route.stations[to].id)) continue
    const section = positions.slice(from, to + 1), first = from
    from = to
    if (section.some((position, i) => position === null || i > 0 && !(position - section[i - 1]! >= 1))) continue
    const origin = section[0]!, length = section[section.length - 1]! - origin, count = Math.max(20, Math.round(length / STEP_METRES)), step = length / count
    const limits = Array.from({ length: count + 1 }, (_, i) => {
      const distance = i * step
      if (distance < RADIUS_ARM_METRES || distance > length - RADIUS_ARM_METRES) return train.maxSpeedKmh / 3.6
      const radius = radiusThrough(at(origin + distance - RADIUS_ARM_METRES), at(origin + distance), at(origin + distance + RADIUS_ARM_METRES))
      return Math.min(train.maxSpeedKmh, Math.sqrt(radius * CANT_TOTAL_MM / 11.8)) / 3.6
    })
    const forward = cumulativeTimes(limits, step, train), reverse = cumulativeTimes(limits.slice().reverse(), step, train)
    const timeAt = (times: number[], distance: number) => { const index = Math.min(count - 1, Math.max(0, Math.floor(distance / step))); return times[index] + (times[index + 1] - times[index]) * Math.min(1, distance / step - index) }
    for (let i = 1; i < section.length; i++) {
      const start = section[i - 1]! - origin, end = section[i]! - origin
      result[first + i - 1] = { forwardSeconds: seconds(timeAt(forward, end) - timeAt(forward, start)), reverseSeconds: seconds(timeAt(reverse, length - start) - timeAt(reverse, length - end)) }
    }
  }
  return result
}
/** 근거 메모에 남기는 계산 조건 한 줄. */
export const RUN_TIME_NOTE_PREFIX = '[주행시간 추정]'
export function runTimeNote(train: TrainPreset): string {
  return `${RUN_TIME_NOTE_PREFIX} ${train.label} 최고 ${train.maxSpeedKmh}km/h, 가속 ${train.acceleration}·감속 ${train.deceleration}km/h/s, 캔트+부족량 ${CANT_TOTAL_MM}mm, 여유 ${Math.round((TIME_MARGIN - 1) * 100)}%. 평면 선형 기준 가정이며 기울기·신호 미반영, 직접 입력한 구간 제외.`
}
