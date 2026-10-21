// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportRouteImage, type ExportRequest } from './routeImageExport'
import { routeBasis } from './operationsAnalysis'
import { drawSvgRaster } from './svgRaster'
vi.mock('./svgFonts', () => ({ embedSvgFonts: vi.fn(async () => []) }))
vi.mock('./svgRaster', () => ({ drawSvgRaster: vi.fn(async () => {}) }))
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ font: '', setTransform: vi.fn(), drawImage: vi.fn(), measureText: (text: string) => ({ width: [...text].length * 10, actualBoundingBoxAscent: 10 }) } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['PNG'], { type: 'image/png' })))
})
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })
const read = (blob: Blob) => new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.readAsText(blob) })
function request(): ExportRequest {
  const evidence = { sourceName: '검토 가정', sourceUrl: null, baseYear: 2026, note: '' }
  const route = { id: 'r', name: '도심선', geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.1, 37]] as [number, number][] }, stations: ['가', '나', '다'].map((name, i) => ({ id: name, name, coordinate: [127 + i * .05, 37] as [number, number], along: { segment: 0, t: i / 2 } })) }
  const common = { routeId: route.id, basis: routeBasis(route), headwaySeconds: 600, dwellSeconds: 30, turnaroundStartSeconds: 120, turnaroundEndSeconds: 120, capacityPerTrain: 500, serviceStartMinutes: 300, serviceEndMinutes: 1500, segments: [{ fromStationId: '가', toStationId: '나', forwardSeconds: 120, reverseSeconds: 120 }, { fromStationId: '나', toStationId: '다', forwardSeconds: 120, reverseSeconds: 120 }], evidence }
  return { mode: 'schematic', scope: 'route', format: 'svg', preset: 'x', viewport: { width: 1200, height: 675 }, includeBaseline: false, soloLineId: null, theme: 'light', visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, scenario: { schemaVersion: 1, id: 's', name: '예시', updatedAt: '', dataVersion: '', routes: [route], operationalStudy: { schemaVersion: 1, conditions: { serviceDate: '2026-10-21', periodStartMinutes: 420, periodEndMinutes: 480, accessMinutes: 0, egressMinutes: 0, transferWalkMinutes: 2, evidence }, profiles: [{ ...common, serviceId: 'local', serviceName: '보통 열차', serviceKind: 'local', stopStationIds: ['가', '나', '다'] }, { ...common, serviceId: 'express', serviceName: '급행 열차', serviceKind: 'express', stopStationIds: ['가', '다'] }], snapshots: [] } } }
}
it('draws the express service inside the route diagram and rasterizes the identical SVG without changing the scenario', async () => {
  const input = request(), before = JSON.stringify(input)
  const svg = await exportRouteImage(input), xml = await read(svg.blob)
  expect(xml).toContain('가~다 급행 열차'); expect(xml).toContain('급행 정차')
  expect(xml).not.toContain('보통 열차')
  expect(xml).toMatch(/stroke="#ff0000"/)
  expect(svg.filename).toContain('노선도')
  const png = await exportRouteImage({ ...input, format: 'png' })
  expect(png.blob.type).toBe('image/png')
  expect(await read(vi.mocked(drawSvgRaster).mock.calls[0][0])).toBe(xml)
  expect(JSON.stringify(input)).toBe(before)
})
it('omits stale express assumptions and the whole-network diagram rather than drawing misleading services', async () => {
  const stale = request(); stale.scenario.routes[0].stations[1].coordinate[0] += .001
  expect(await read((await exportRouteImage(stale)).blob)).not.toContain('급행 열차')
  expect(await read((await exportRouteImage({ ...request(), scope: 'network' })).blob)).not.toContain('급행 열차')
})
