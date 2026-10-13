import { routeAlignment, routeSegments } from './alignment'
import { projectToSegments } from './stationAlong'
import type { Coordinate, ScenarioRoute } from '../types'

type ScreenPoint = { x: number; y: number }
export type EditPreview = { coordinate: Coordinate; label: string; anchor: boolean }

export function stationPreview(route: ScenarioRoute, point: Coordinate, click: ScreenPoint, project: (coordinate: Coordinate) => ScreenPoint): EditPreview {
  const anchors = routeAlignment(route).anchors
  const distance = (coordinate: Coordinate) => {
    try { const screen = project(coordinate); return Math.hypot(screen.x - click.x, screen.y - click.y) } catch { return Infinity }
  }
  const close = anchors.map(coordinate => ({ coordinate, distance: distance(coordinate) })).filter(item => item.distance <= 14).sort((a, b) => a.distance - b.distance)[0]
  if (close) return { coordinate: close.coordinate, label: '앵커에 역 추가', anchor: true }
  const nearest = projectToSegments(routeSegments(route), point)
  if (nearest && distance(nearest.coordinate) <= 24) return { coordinate: nearest.coordinate, label: '선 위에 역 추가', anchor: false }
  return { coordinate: point, label: anchors.length ? '선을 늘려 역 추가' : '첫 역 추가', anchor: false }
}
