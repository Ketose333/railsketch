// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Size } from './routeImage'
import { cardLayout, drawRouteCard } from './routeImage'
import { drawSchematicCard } from './schematicImage'

type MapOptions = { container: HTMLElement; pixelRatio: number; canvasContextAttributes: { antialias: boolean }; bounds: number[] }
let lastMap: RasterMap
let projectionFailure = false
class RasterMap {
  handlers = new Map<string, () => void>()
  source: HTMLCanvasElement
  sourceSize: Size
  remove = vi.fn(() => { this.source.width = 0; this.source.height = 0 })
  constructor(public options: MapOptions) {
    lastMap = this
    this.source = document.createElement('canvas')
    this.source.width = Math.ceil(Math.round(parseFloat(options.container.style.width)) * options.pixelRatio)
    this.source.height = Math.ceil(Math.round(parseFloat(options.container.style.height)) * options.pixelRatio)
    this.sourceSize = { width: this.source.width, height: this.source.height }
    queueMicrotask(() => this.handlers.get('load')?.())
  }
  addSource() {} addLayer() {} getSource() { return { setData() {} } }
  on(event: string, callback: () => void) { this.handlers.set(event, callback) }
  once(event: string, callback: () => void) { this.handlers.set(event, callback); if (event === 'idle') queueMicrotask(callback) }
  areTilesLoaded() { return true }
  triggerRepaint() { this.handlers.get('render')?.() }
  getCanvas() { return this.source }
  project() { if (projectionFailure) throw Error('projection failed'); return { x: 100, y: 70 } }
}
vi.mock('maplibre-gl', () => ({ Map: RasterMap }))
vi.mock('./theme', async original => ({ ...await original<typeof import('./theme')>(), fetchMapStyle: async () => ({ version: 8, sources: {}, layers: [] }) }))
vi.mock('./routeImage', async original => ({ ...await original<typeof import('./routeImage')>(), drawRouteCard: vi.fn() }))
vi.mock('./schematicImage', async original => ({ ...await original<typeof import('./schematicImage')>(), drawSchematicCard: vi.fn() }))
vi.mock('./svgFonts', () => ({ embedSvgFonts: vi.fn(async () => []) }))
vi.mock('./svgRaster', () => ({ drawSvgRaster: vi.fn(async (_blob, raster: import('./cardRaster').CardRaster) => { raster.ctx.drawImage({ width: raster.size.width, height: raster.size.height } as HTMLCanvasElement, 0, 0, raster.size.width, raster.size.height) }) }))
const { exportRouteImage, isCancelled } = await import('./routeImageExport')
type ContextRecord = { canvas: HTMLCanvasElement; initialSize: Size; ctx: CanvasRenderingContext2D; transform: ReturnType<typeof vi.fn>; draws: { sourceSize: Size; args: number[]; smoothing: boolean; quality: string }[] }
let records: ContextRecord[] = [], encodedSizes: Size[] = []

beforeEach(() => {
  records = []; encodedSizes = []; projectionFailure = false
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const canvas = this, transform = vi.fn(), draws: ContextRecord['draws'] = []
    const ctx = {
      canvas, font: '', imageSmoothingEnabled: false, imageSmoothingQuality: 'low', setTransform: transform,
      measureText: (text: string) => ({ width: [...text].length * 12 }),
      drawImage(source: HTMLCanvasElement, ...args: number[]) { draws.push({ sourceSize: { width: source.width, height: source.height }, args, smoothing: ctx.imageSmoothingEnabled, quality: ctx.imageSmoothingQuality }) },
    } as unknown as CanvasRenderingContext2D
    records.push({ canvas, initialSize: { width: canvas.width, height: canvas.height }, ctx, transform, draws })
    return ctx
  })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, callback, type) {
    encodedSizes.push({ width: this.width, height: this.height })
    callback(new Blob(['png'], { type }))
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks() })

const request = (): import('./routeImageExport').ExportRequest => ({
  mode: 'schematic', preset: 'x', viewport: { width: 1200, height: 675 }, includeBaseline: false, includeScenarioName: false, soloLineId: null, theme: 'light',
  visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true },
  baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null },
  scenario: { schemaVersion: 1, id: 's', name: '검수', updatedAt: '', dataVersion: '', routes: [{ id: 'r', name: '시험 노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
    { id: 'a', name: '출발', coordinate: [127, 37], along: { segment: 0, t: 0 } },
    { id: 'b', name: '도착', coordinate: [128, 38], along: { segment: 0, t: 1 } },
  ] }] },
})
const expectReleased = () => records.forEach(record => expect([record.canvas.width, record.canvas.height]).toEqual([0, 0]))

describe('supersampled PNG export', () => {
  it('draws vectors at 3x, downsamples once with high smoothing, and encodes the original PNG size', async () => {
    const input = request(), before = JSON.stringify(input.scenario)
    const result = await exportRouteImage(input)
    expect(result.size).toEqual({ width: 1200, height: 675 })
    expect(result.filename).toBe('railsketch-시험-노선-노선도-1200x675.png')
    expect(encodedSizes).toEqual([{ width: 1200, height: 675 }])
    expect(records.map(record => record.initialSize)).toEqual([{ width: 300, height: 150 }, { width: 3600, height: 2025 }, { width: 1200, height: 675 }])
    expect(records[1].transform).toHaveBeenCalledWith(3, 0, 0, 3, 0, 0)
    expect(records[1].draws[0]).toEqual({ sourceSize: { width: 1200, height: 675 }, args: [0, 0, 1200, 675], smoothing: true, quality: 'high' })
    expect(records[2].draws).toEqual([{ sourceSize: { width: 3600, height: 2025 }, args: [0, 0, 3600, 2025, 0, 0, 1200, 675], smoothing: true, quality: 'high' }])
    expect(vi.mocked(drawSchematicCard).mock.calls[0][0]).toEqual(expect.objectContaining({ serialize: expect.any(Function) }))
    expect(JSON.stringify(input.scenario)).toBe(before)
    expectReleased()
  })

  it('does not allocate an extra resize canvas at the 4096px resource limit', async () => {
    const result = await exportRouteImage({ ...request(), preset: 'hires', viewport: { width: 3000, height: 1600 } })
    expect(result.size).toEqual({ width: 4096, height: 2185 })
    expect(records).toHaveLength(2)
    expect(records[1].transform).toHaveBeenCalledWith(1, 0, 0, 1, 0, 0)
    expect(records[1].draws).toHaveLength(1)
    expect(encodedSizes).toEqual([{ width: 4096, height: 2185 }])
    expectReleased()
  })

  it('increases map capture resolution while keeping viewport, MSAA, line scale and logical station-label centers', async () => {
    const input = { ...request(), mode: 'map' as const }, before = JSON.stringify(input.scenario)
    const result = await exportRouteImage(input)
    const layout = cardLayout(1200, 675, 0, false), options = lastMap.options
    expect(parseFloat(options.container.style.width)).toBeCloseTo(layout.map.width / layout.pixelRatio, 9)
    expect(parseFloat(options.container.style.height)).toBeCloseTo(layout.map.height / layout.pixelRatio, 9)
    expect(options.pixelRatio).toBeCloseTo(layout.pixelRatio * 3, 9)
    expect(options.canvasContextAttributes.antialias).toBe(true)
    expect(options.bounds).toEqual([127, 37, 128, 38])
    expect(records[1].initialSize).toEqual({ width: layout.map.width * 3, height: layout.map.height * 3 })
    const labels = vi.mocked(drawRouteCard).mock.calls[0][5]!.labels!
    expect(labels[0].x).toBeCloseTo(layout.map.x + 100 * options.pixelRatio * layout.map.width / lastMap.sourceSize.width, 9)
    expect(labels[0].y).toBeCloseTo(layout.map.y + 70 * options.pixelRatio * layout.map.height / lastMap.sourceSize.height, 9)
    expect(records.at(-1)!.draws[0].smoothing).toBe(true)
    expect(records.at(-1)!.draws[0].quality).toBe('high')
    expect(result.size).toEqual({ width: 1200, height: 675 })
    expect(lastMap.remove).toHaveBeenCalledOnce()
    expect(document.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(JSON.stringify(input.scenario)).toBe(before)
    expectReleased()
  })

  it.each([true, false, undefined])('never sends a scenario subtitle or reserves its row in map PNG (legacy %s)', async includeScenarioName => {
    const input = { ...request(), mode: 'map' as const, includeScenarioName }, before = JSON.stringify(input.scenario)
    await exportRouteImage(input)
    const [, layout, info] = vi.mocked(drawRouteCard).mock.calls[0]
    expect(layout).toEqual(cardLayout(1200, 675))
    expect(layout.map.y).toBe(layout.title.y + layout.title.height + layout.sectionGap)
    expect(info.scenarioName).toBeUndefined()
    expect(info.routeName).toBe(input.scenario.routes[0].name)
    expect(JSON.stringify(input.scenario)).toBe(before)
    expect(lastMap.remove).toHaveBeenCalledOnce()
    expectReleased()
  })

  it('releases raster and output canvases immediately when encoding is cancelled and ignores a late blob', async () => {
    let late: BlobCallback | undefined
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation(callback => { late = callback })
    const controller = new AbortController(), pending = exportRouteImage(request(), controller.signal)
    await vi.waitFor(() => expect(late).toBeDefined())
    expect([records[0].canvas.width, records[0].canvas.height]).toEqual([0, 0])
    expect([records[1].canvas.width, records[1].canvas.height]).toEqual([0, 0])
    expect([records[2].canvas.width, records[2].canvas.height]).toEqual([1200, 675])
    controller.abort()
    const error = await pending.catch(value => value)
    expect(isCancelled(error)).toBe(true)
    expectReleased()
    late!(new Blob(['late']))
    await Promise.resolve()
    expectReleased()
  })

  it('releases both canvases when PNG encoding returns no blob', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation(callback => callback(null))
    await expect(exportRouteImage(request())).rejects.toThrow('PNG 파일을 만들지 못했습니다.')
    expect(records).toHaveLength(3)
    expectReleased()
  })

  it('releases the map copy and raster when map projection fails before encoding', async () => {
    projectionFailure = true
    await expect(exportRouteImage({ ...request(), mode: 'map' })).rejects.toThrow('projection failed')
    expect(encodedSizes).toHaveLength(0)
    expect(lastMap.remove).toHaveBeenCalledOnce()
    expect(document.querySelector('[aria-hidden="true"]')).toBeNull()
    expectReleased()
  })

  it('releases the raster when diagram rendering fails before a resize canvas exists', async () => {
    vi.mocked(drawSchematicCard).mockImplementationOnce(() => { throw Error('diagram failed') })
    await expect(exportRouteImage(request())).rejects.toThrow('diagram failed')
    expect(records).toHaveLength(1)
    expect(encodedSizes).toHaveLength(0)
    expectReleased()
  })
})
