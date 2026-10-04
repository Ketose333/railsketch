import type { Coordinate, ScenarioStation, StationAlong } from '../types'

/**
 * 가상 정차역의 선 위 위치(#68). segment 는 앵커 구간 번호, t 는 그 구간 샘플 선 위 길이 비율(0~1)이다.
 * 길이는 위도 cos 보정 평면 거리(m)이며, 이 모듈의 함수만으로 계산한다(가져오기 검증과 편집이 같은 값을 쓰게).
 * alignment 에 의존하지 않는 순수 계산이라 alignment.ts·scenario.ts 가 함께 가져다 쓴다.
 */
const METRES_PER_DEGREE = 6371000 * Math.PI / 180
/** 가져오기에서 along 으로 계산한 좌표와 저장 좌표의 허용 차이(m). */
export const ALONG_TOLERANCE_METRES = 1

/** 두 점 사이 거리(m). 경도 폭은 두 점 평균 위도의 cos 로 보정한다. */
export function planarDistance(a: Coordinate, b: Coordinate): number {
  const xScale = Math.cos((a[1] + b[1]) / 2 * Math.PI / 180)
  return Math.hypot((b[0] - a[0]) * xScale, b[1] - a[1]) * METRES_PER_DEGREE
}
/** 구간 샘플 선의 길이(m). */
export function polylineLength(points: Coordinate[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += planarDistance(points[i - 1], points[i])
  return total
}
const lerp = (a: Coordinate, b: Coordinate, f: number): Coordinate => f <= 0 ? [a[0], a[1]] : f >= 1 ? [b[0], b[1]] : [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]

/**
 * 구간 샘플 선과 각 변의 길이(m)를 한 번만 잰 값. 같은 구간에 역이 여러 개여도 삼각함수 계산을 반복하지 않게 한다.
 * total 은 polylineLength 와 같은 순서로 더해 비트 단위로 같다.
 */
export type MeasuredSegment = { points: Coordinate[]; lengths: number[]; total: number }
export function measureSegment(points: Coordinate[]): MeasuredSegment {
  const lengths: number[] = []
  let total = 0
  for (let i = 1; i < points.length; i++) { const length = planarDistance(points[i - 1], points[i]); lengths.push(length); total += length }
  return { points, lengths, total }
}
/**
 * 잰 구간 위 길이 비율 t 의 점. 남은 길이를 변마다 빼 나가는 순서는 좌표를 비트 단위로 고정하는 계약의 일부다
 * (누적합 이분 탐색은 반올림이 달라져 쓰지 않는다). 변마다 하는 일은 뺄셈 하나뿐이다.
 */
export function pointOnMeasured({ points, lengths, total }: MeasuredSegment, t: number): Coordinate {
  if (!points.length) throw Error('역을 놓을 구간이 없습니다.')
  const first = points[0], last = points[points.length - 1]
  if (t <= 0) return [first[0], first[1]]
  if (t >= 1) return [last[0], last[1]]
  if (total === 0) return [first[0], first[1]]
  let remaining = t * total
  for (let i = 1; i < points.length; i++) {
    const length = lengths[i - 1]
    if (remaining <= length && length > 0) return lerp(points[i - 1], points[i], remaining / length)
    remaining -= length
  }
  return [last[0], last[1]]
}
/** 샘플 선 위 길이 비율 t 의 점. t=0 은 첫 점, t=1 은 끝 점과 정확히 같다. 길이 0 인 선은 첫 점. */
export function pointAtRatio(points: Coordinate[], t: number): Coordinate {
  return pointOnMeasured(measureSegment(points), t)
}

export function isAlongInRange(along: StationAlong, segmentCount: number): boolean {
  return Number.isInteger(along.segment) && along.segment >= 0 && along.segment < segmentCount && Number.isFinite(along.t) && along.t >= 0 && along.t <= 1
}
/** along 의 좌표. segments 는 sampleAlignmentSegments 결과(구간별 샘플 선). */
export function alongCoordinate(segments: Coordinate[][], along: StationAlong): Coordinate {
  if (!isAlongInRange(along, segments.length)) throw Error('역의 선 위 위치가 올바르지 않습니다.')
  return pointAtRatio(segments[along.segment], along.t)
}

export type Projection = { along: StationAlong; coordinate: Coordinate; distance: number }
/** 선 위에서 point 에 가장 가까운 점. 거리는 m. 구간이 없으면 null. 같은 거리면 앞 구간을 고른다. */
export function projectToSegments(segments: Coordinate[][], point: Coordinate): Projection | null {
  const xScale = Math.cos(point[1] * Math.PI / 180)
  let best: { segment: number; edge: number; fraction: number; distance: number } | null = null
  segments.forEach((points, segment) => {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i]
      const ax = (point[0] - a[0]) * xScale, ay = point[1] - a[1]
      const dx = (b[0] - a[0]) * xScale, dy = b[1] - a[1], length = dx * dx + dy * dy
      const fraction = length ? Math.max(0, Math.min(1, (ax * dx + ay * dy) / length)) : 0
      const distance = Math.hypot(ax - fraction * dx, ay - fraction * dy) * METRES_PER_DEGREE
      if (!best || distance < best.distance) best = { segment, edge: i - 1, fraction, distance }
    }
  })
  if (!best) return null
  const found = best as { segment: number; edge: number; fraction: number; distance: number }
  const measured = measureSegment(segments[found.segment])
  let before = 0
  for (let i = 0; i < found.edge; i++) before += measured.lengths[i]
  const edgeLength = measured.lengths[found.edge] ?? 0
  const t = measured.total > 0 ? Math.max(0, Math.min(1, (before + found.fraction * edgeLength) / measured.total)) : 0
  const along = { segment: found.segment, t }
  return { along, coordinate: pointOnMeasured(measured, t), distance: found.distance }
}

/** 역 순서: along 있는 역은 (segment, t) 오름차순, 선 밖 역은 뒤에 기존 상대 순서대로(안정 정렬). */
export function sortStations(stations: ScenarioStation[]): ScenarioStation[] {
  const on = stations.map((station, index) => ({ station, index })).filter(item => item.station.along)
  on.sort((a, b) => a.station.along!.segment - b.station.along!.segment || a.station.along!.t - b.station.along!.t || a.index - b.index)
  return [...on.map(item => item.station), ...stations.filter(station => !station.along)]
}

/** 편집 뒤 각 역의 새 along(null 이면 선 밖 역). 기본값은 기존 along 유지. */
export type AlongRemap = (station: ScenarioStation) => StationAlong | null

const offLine = (station: ScenarioStation): ScenarioStation => {
  const { along: _along, ...rest } = station
  return { ...rest, coordinate: [station.coordinate[0], station.coordinate[1]] }
}
/**
 * 선 편집 뒤 역을 맞춘다. remap 결과가 새 선의 구간 범위 안이면 그 위치로 좌표를 다시 계산하고,
 * 아니면 선 밖 역으로 두며 좌표는 마지막 값을 유지한다. 결과는 정렬한다.
 */
export function syncStations(stations: ScenarioStation[], segments: Coordinate[][], remap: AlongRemap = station => station.along ?? null): ScenarioStation[] {
  // 구간별 변 길이는 역이 처음 쓰는 순간 한 번만 잰다(드래그 중 매 프레임 호출되므로).
  const measured = new Map<number, MeasuredSegment>()
  const measure = (index: number) => { let item = measured.get(index); if (!item) { item = measureSegment(segments[index]); measured.set(index, item) } return item }
  return sortStations(stations.map(station => {
    const along = remap(station)
    if (!along || !isAlongInRange(along, segments.length)) return offLine(station)
    return { ...station, along: { segment: along.segment, t: along.t }, coordinate: pointOnMeasured(measure(along.segment), along.t) }
  }))
}

/**
 * 앵커 삭제에 따른 along 재배치. oldLengths 는 삭제 전 구간 길이(m), anchorCount 는 삭제 전 앵커 수.
 * 내부 앵커는 두 구간을 길이 비율로 합치고, 첫/끝 앵커는 붙어 있던 구간의 역을 선 밖으로 보낸다.
 */
export function remapForRemovedAnchor(index: number, anchorCount: number, oldLengths: number[]): AlongRemap {
  const last = anchorCount - 1
  return station => {
    const along = station.along
    if (!along || anchorCount - 1 < 2) return null
    if (index === 0) return along.segment === 0 ? null : { segment: along.segment - 1, t: along.t }
    if (index === last) return along.segment === last - 1 ? null : along
    if (along.segment < index - 1) return along
    if (along.segment > index) return { segment: along.segment - 1, t: along.t }
    const before = oldLengths[index - 1] ?? 0, after = oldLengths[index] ?? 0, total = before + after
    if (total <= 0) return { segment: index - 1, t: 0 }
    const t = along.segment === index - 1 ? along.t * before / total : (before + along.t * after) / total
    return { segment: index - 1, t: Math.max(0, Math.min(1, t)) }
  }
}
