import type { Coordinate } from '../types'

export type Bbox = [number, number, number, number]
export type InitialView = { kind: 'bounds'; bounds: Bbox } | { kind: 'center'; center: Coordinate; zoom: number }

export const SEOUL_CENTER: Coordinate = [126.978, 37.5665]
/** 이보다 넓은 범위(약 50km 초과)는 통째로 맞추면 선로가 읽히지 않는다. */
export const MAX_FIT_SPAN_DEGREES = 0.5
export const WIDE_AREA_ZOOM = 10.6

const inside = (point: Coordinate, box: Bbox) => point[0] >= box[0] && point[0] <= box[2] && point[1] >= box[1] && point[1] <= box[3]

/** coverage.bbox 기준 초기 지도 범위. 좁으면 범위에 맞추고, 너무 넓으면 서울 중심(범위 밖이면 범위 중심)의 적정 줌. */
export function initialView(bbox: Bbox): InitialView {
  const latitude = (bbox[1] + bbox[3]) / 2
  const span = Math.max((bbox[2] - bbox[0]) * Math.cos(latitude * Math.PI / 180), bbox[3] - bbox[1])
  if (span <= MAX_FIT_SPAN_DEGREES) return { kind: 'bounds', bounds: bbox }
  return { kind: 'center', center: inside(SEOUL_CENTER, bbox) ? SEOUL_CENTER : [(bbox[0] + bbox[2]) / 2, latitude], zoom: WIDE_AREA_ZOOM }
}
