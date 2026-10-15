// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportRouteImage, type ExportRequest } from './routeImageExport'
import { embedSvgFonts } from './svgFonts'
import { drawSvgRaster } from './svgRaster'

vi.mock('./svgFonts', () => ({ embedSvgFonts: vi.fn(async () => []) }))
vi.mock('./svgRaster', () => ({ drawSvgRaster: vi.fn(async () => {}) }))
let canvases: HTMLCanvasElement[]
beforeEach(() => {
  canvases = []
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvases.push(this)
    return { font: '', setTransform: vi.fn(), drawImage: vi.fn(), measureText: (value: string) => ({ width: [...value].length * 12, actualBoundingBoxAscent: 10 }) } as unknown as CanvasRenderingContext2D
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['PNG'], { type: 'image/png' })))
})
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })
const read = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(reader.result as string); reader.onerror = reject; reader.readAsText(blob)
})
const request = (): ExportRequest => ({
  mode: 'schematic', format: 'svg', preset: 'x', viewport: { width: 1200, height: 675 }, includeBaseline: false, includeScenarioName: false, soloLineId: null, theme: 'light',
  visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true },
  baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null },
  scenario: { schemaVersion: 1, id: 's', name: '검수', updatedAt: '', dataVersion: '', routes: [{ id: 'r', name: '시청 & <환승>', color: '#d9485f', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
    { id: 'a', name: '출발', coordinate: [127, 37], along: { segment: 0, t: 0 } },
    { id: 'b', name: '도착', coordinate: [128, 38], along: { segment: 0, t: 1 } },
  ] }] },
})
describe('canonical SVG export', () => {
  it('downloads real vectors and feeds the identical document to PNG rasterization without changing source data', async () => {
    const input = request(), before = JSON.stringify(input)
    const result = await exportRouteImage(input), xml = await read(result.blob)
    expect(result.blob.type).toBe('image/svg+xml')
    expect(result.filename).toBe('railsketch-시청-환승-노선도-1200x675.svg')
    expect(result.size).toEqual({ width: 1200, height: 675 })
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml')
    expect(doc.querySelector('parsererror')).toBeNull()
    expect(doc.querySelectorAll('path').length).toBeGreaterThan(5)
    expect(doc.querySelectorAll('circle').length).toBeGreaterThan(5)
    expect(doc.querySelector('text')!.textContent).toBe('시청 & <환승>')
    expect(doc.querySelectorAll('script,image,foreignObject,[onload]')).toHaveLength(0)
    expect(drawSvgRaster).not.toHaveBeenCalled()
    const png = await exportRouteImage({ ...input, format: 'png' })
    expect(png.blob.type).toBe('image/png')
    expect(png.filename.endsWith('.png')).toBe(true)
    expect(await read(vi.mocked(drawSvgRaster).mock.calls[0][0])).toBe(xml)
    expect(JSON.stringify(input)).toBe(before)
    expect(canvases.every(canvas => !canvas.width && !canvas.height)).toBe(true)
  })
  it.each(['route', 'network'] as const)('omits the scenario name and its row for every legacy flag in %s scope', async scope => {
    const input = { ...request(), scope, includeScenarioName: true }
    input.scenario.name = '서울 도심 환승망 검수'
    const source = JSON.stringify(input.scenario)
    const enabled = await read((await exportRouteImage(input)).blob)
    const disabled = await read((await exportRouteImage({ ...input, includeScenarioName: false })).blob)
    const { includeScenarioName: _legacy, ...withoutFlag } = input
    expect(await read((await exportRouteImage(withoutFlag)).blob)).toBe(enabled)
    expect(enabled).toBe(disabled)
    expect(enabled).not.toContain(input.scenario.name)
    const doc = new DOMParser().parseFromString(enabled, 'image/svg+xml')
    expect(doc.querySelector('text')!.textContent).toBe(scope === 'network' ? '전체 가상망' : '시청 & <환승>')
    expect(doc.documentElement.textContent).toContain('© OpenStreetMap contributors')
    expect(JSON.stringify(input.scenario)).toBe(source)
    expect(canvases.every(canvas => !canvas.width && !canvas.height)).toBe(true)
  })
  it('rejects SVG map and unsupported formats before allocating any image resources', async () => {
    await expect(exportRouteImage({ ...request(), mode: 'map' })).rejects.toThrow('SVG는 노선도에서만')
    await expect(exportRouteImage({ ...request(), format: 'html' as 'svg' })).rejects.toThrow('지원하지 않는 이미지 형식')
    expect(canvases).toHaveLength(0)
  })
  it('releases measurement resources and returns no output when font embedding fails', async () => {
    vi.mocked(embedSvgFonts).mockRejectedValueOnce(Error('font failure'))
    await expect(exportRouteImage(request())).rejects.toThrow('font failure')
    expect(drawSvgRaster).not.toHaveBeenCalled()
    expect(canvases).toHaveLength(1)
    expect(canvases.every(canvas => !canvas.width && !canvas.height)).toBe(true)
  })
})
