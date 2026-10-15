// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
import { exportRouteImage, type ExportRequest } from './routeImageExport'
import { drawRouteCard } from './routeImage'
import { drawSchematicCard } from './schematicImage'
import { blankScenario } from './scenario'

let capturedStyle: StyleSpecification
vi.mock('maplibre-gl', () => ({ Map: class {
  constructor(options: { style: StyleSpecification }) { capturedStyle = options.style }
  on(event: string, fn: () => void) { if (event === 'load') queueMicrotask(fn); return this }
  once(_event: string, fn: () => void) { queueMicrotask(fn); return this }
  addSource() {} addLayer() {} getSource() { return { setData() {} } }
  areTilesLoaded() { return true } triggerRepaint() {} remove() {}
  getCanvas() { return { width: 600, height: 400 } }
  project() { return { x: 100, y: 100 } }
} }))
vi.mock('./theme', async original => ({ ...await original<typeof import('./theme')>(), fetchMapStyle: async () => ({ version: 8, sources: {}, layers: [{ id: 'road-names', type: 'symbol', source: 'x', layout: { 'text-field': '{name}', 'icon-image': 'road' } }] }) }))
vi.mock('./routeImage', async original => ({ ...await original<typeof import('./routeImage')>(), drawRouteCard: vi.fn() }))
vi.mock('./schematicImage', async original => ({ ...await original<typeof import('./schematicImage')>(), drawSchematicCard: vi.fn() }))
vi.mock('./svgFonts', () => ({ embedSvgFonts: vi.fn(async () => []) }))
vi.mock('./svgRaster', () => ({ drawSvgRaster: vi.fn(async () => {}) }))
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })
const request = (): ExportRequest => {
  const scenario = blankScenario('fixture'); scenario.routes[0].geometry.coordinates = [[127, 37], [128, 38]]
  scenario.routes[0].stations = [{ id: 'a', name: '처음', coordinate: [127, 37], along: { segment: 0, t: 0 } }, { id: 'b', name: '마지막', coordinate: [128, 38], along: { segment: 0, t: 1 } }]
  return { scenario, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }, soloLineId: null, theme: 'light', preset: 'x', viewport: { width: 1200, height: 675 }, includeBaseline: true, includeScenarioName: true }
}
it.each(['all', 'selected', 'hidden'] as const)('지도 PNG는 %s 역명 모드를 반영하고 카드 제목은 남긴다', async stationNameMode => {
  const ctx = { drawImage() {}, setTransform() {}, measureText: () => ({ width: 12 }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'])))
  const result = await exportRouteImage({ ...request(), stationNameMode, selectedStationIndex: 1 })
  expect(result.blob.size).toBeGreaterThan(0)
  const args = vi.mocked(drawRouteCard).mock.calls[0]
  expect(args[2].routeName).toBe(request().scenario.routes[0].name)
  expect(args[5]?.labels?.map(label => label.name)).toEqual(stationNameMode === 'all' ? ['처음', '마지막'] : stationNameMode === 'selected' ? ['마지막'] : [])
  expect(capturedStyle.layers[0]).toMatchObject({ layout: { 'text-field': stationNameMode === 'hidden' ? '' : '{name}', 'icon-image': 'road' } })
})
it('노선도 PNG는 지도 텍스트 숨김과 독립적으로 모든 정차역 이름을 유지한다', async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ setTransform() {}, drawImage() {}, measureText: () => ({ width: 12 }) } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['png'])))
  await exportRouteImage({ ...request(), mode: 'schematic', stationNameMode: 'hidden' })
  expect(vi.mocked(drawSchematicCard).mock.calls[0][4].stops.map(stop => stop.station.name)).toEqual(['처음', '마지막'])
})
