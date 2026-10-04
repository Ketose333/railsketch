import { STATUS } from '../config'
import { schematicLineDisplayName } from './lineDisplayName'
import type { BaselineStation, Coordinate, NetworkStatus, RailLine, TrackSegment } from '../types'

export type RailMode = RailLine['mode']
/** 도시·광역·일반·고속 순. */
export const MODE_ORDER: RailMode[] = ['urban', 'regional', 'conventional', 'high_speed']
export const MODE_LABEL: Record<RailMode, string> = { urban: '도시철도', regional: '광역철도', conventional: '일반철도', high_speed: '고속철도' }

const normalize = (value: string) => value.toLocaleLowerCase('ko-KR').replace(/\s+/g, '')

/** 노선명·id·운행 유형 이름에 검색어가 포함된 노선(띄어쓰기·대소문자 무시). 빈 검색어는 전체. */
export function searchLines(lines: RailLine[], query: string): RailLine[] {
  const needle = normalize(query)
  if (!needle) return lines
  return lines.filter(line => [line.name, schematicLineDisplayName(line), schematicLineDisplayName(line, lines), line.id, MODE_LABEL[line.mode]].some(text => normalize(text).includes(needle)))
}

export type LineGroup = { status: NetworkStatus; label: string; total: number; lines: RailLine[] }

/** 상태별 그룹. 그룹 안은 운행 유형(도시·광역·일반·고속) 순, 같은 유형 안은 이름 순. total 은 검색 전 개수. */
export function groupLines(lines: RailLine[], query: string): LineGroup[] {
  const matched = new Set(searchLines(lines, query))
  return STATUS.map(({ key, label }) => {
    const all = lines.filter(line => line.status === key)
    const shown = all.filter(line => matched.has(line)).sort((a, b) => MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode) || a.name.localeCompare(b.name, 'ko-KR'))
    return { status: key, label, total: all.length, lines: shown }
  })
}

export type Bounds = [number, number, number, number]

/** 노선 범위: 검증된 물리 선로가 있으면 그 범위, 없으면 노선 선형 범위, 둘 다 없으면 null. */
export function lineBounds(line: RailLine, tracks: TrackSegment[]): Bounds | null {
  const ids = new Set(line.trackSegmentIds ?? [])
  const trackPoints = ids.size ? tracks.filter(track => ids.has(track.id)).flatMap(track => track.geometry.coordinates) : []
  return pointBounds(trackPoints.length ? trackPoints : line.geometry?.coordinates ?? [])
}

/** 선로·선형이 없는 노선의 대안 범위: 그 노선 소속 역 좌표 범위(좌표 있는 역이 없으면 null). */
export function stationBounds(stations: BaselineStation[], lineId: string): Bounds | null {
  return pointBounds(stations.filter(station => station.coordinate && station.lineIds.includes(lineId)).map(station => station.coordinate!))
}

export function pointBounds(points: Coordinate[]): Bounds | null {
  if (!points.length) return null
  const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const point of points) {
    box[0] = Math.min(box[0], point[0]); box[1] = Math.min(box[1], point[1])
    box[2] = Math.max(box[2], point[0]); box[3] = Math.max(box[3], point[1])
  }
  return Number.isFinite(box[0]) ? box : null
}

/**
 * 지도에서 실제로 강조할 노선. 표시가 꺼진 상태의 노선은 강조하지 않고,
 * 단독 보기 중에는 단독 노선만 강조할 수 있다(다른 노선 강조가 남은 단독 노선을 흐리게 만들지 않도록, #65).
 */
export function emphasizedLineId(lines: RailLine[], selectedLineId: string | null, visible: Record<NetworkStatus, boolean>, soloLineId: string | null = null): string | null {
  const line = selectedLineId ? lines.find(item => item.id === selectedLineId) : undefined
  if (!line) return null
  if (soloLineId && lines.some(item => item.id === soloLineId)) return line.id === soloLineId ? line.id : null
  return visible[line.status] ? line.id : null
}
