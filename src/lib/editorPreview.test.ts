import { expect, it } from 'vitest'
import { stationPreview } from './editorPreview'
import { placeStation, screenNearTest } from './stationEditing'
import type { Coordinate, ScenarioRoute } from '../types'

it('미리보기와 실제 역 배치가 같은 화면 거리로 정확한 앵커를 우선한다', () => {
  const route: ScenarioRoute = { id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] }, stations: [] }
  const project = (coordinate: Coordinate) => ({ x: (coordinate[0] - 127) * 10000, y: (coordinate[1] - 37) * 10000 })
  for (const [point, anchor] of [[[127.0005, 37.0004], true], [[127.005, 37.0004], false]] as [Coordinate, boolean][]) {
    const screen = project(point)
    const preview = stationPreview(route, point, screen, project)
    const placed = placeStation(route, point, screenNearTest(project, screen), { id: 's', name: '역' }, screenNearTest(project, screen, 14))
    expect(preview.anchor).toBe(anchor)
    expect(placed.route.stations[0].coordinate).toEqual(preview.coordinate)
    expect(placed.placement).toBe(anchor ? 'anchor' : 'snapped')
  }
})
