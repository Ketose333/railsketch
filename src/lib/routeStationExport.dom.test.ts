// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import type { ExportRequest } from './routeImageExport'
import { CARD_STATION_RADIUS, STATION_STROKE_WIDTH } from './theme'

let instance: FakeMap
class FakeMap {
  handlers = new Map<string, () => void>()
  sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>()
  layers = new Map<string, { paint: Record<string, unknown> }>()
  remove = vi.fn()
  constructor() { instance = this; queueMicrotask(() => this.handlers.get('load')?.()) }
  addSource(id: string) { this.sources.set(id, { setData: vi.fn() }) }
  getSource(id: string) { return this.sources.get(id) }
  addLayer(layer: { id: string; paint: Record<string, unknown> }) { this.layers.set(layer.id, layer) }
  on(event: string, callback: () => void) { this.handlers.set(event, callback) }
  once(event: string, callback: () => void) { this.handlers.set(event, callback); if (event === 'idle') queueMicrotask(callback) }
  areTilesLoaded() { return true }
  triggerRepaint() { this.handlers.get('render')?.() }
  getCanvas() { const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 300; return canvas }
  project() { return { x: 100, y: 100 } }
}
vi.mock('maplibre-gl', () => ({ Map: FakeMap }))
vi.mock('./routeImage', async original => ({ ...await original<typeof import('./routeImage')>(), drawRouteCard: vi.fn() }))
const { CARD_BASELINE_GRAY, CARD_BASELINE_WIDTH, exportRouteImage } = await import('./routeImageExport')
afterEach(() => vi.restoreAllMocks())

for (const theme of ['dark', 'light'] as const) {
  it(`exports refreshed route-colored stops with hollow off-line stations and a gray baseline without station markers (${theme})`, async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ version: 8, sources: {}, layers: [] })))
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn(), setTransform: vi.fn() } as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['PNG'], { type: 'image/png' })))
    const request: ExportRequest = {
      preset: 'x', viewport: { width: 1200, height: 675 }, theme, includeBaseline: true, includeScenarioName: false, soloLineId: null,
      visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true },
      baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null },
      scenario: { schemaVersion: 1, id: 's', name: '시나리오', updatedAt: '', dataVersion: '', routes: [{ id: 'r', name: '노선', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
        { id: 'on', name: '연결역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'existing' },
        { id: 'off', name: '선 밖 역', coordinate: [127, 38] },
      ] }] },
    }
    for (const color of [undefined, '#ffffff', '#12151c', '#f43f5e']) {
      request.scenario.routes[0].color = color
      expect((await exportRouteImage(request)).blob.type).toBe('image/png')
      const stops = instance.sources.get('card-stations')!.setData.mock.lastCall![0] as GeoJSON.FeatureCollection
      expect(stops.features.map(feature => feature.properties)).toMatchObject([
        { name: '연결역', onLine: true, color: color ?? '#004A85', linked: true },
        { name: '선 밖 역', onLine: false, color: color ?? '#004A85', linked: false },
      ])
      expect(instance.layers.get('card-stations')!.paint).toMatchObject({ 'circle-stroke-color': ['get', 'color'], 'circle-color': '#ffffff', 'circle-opacity': ['case', ['==', ['get', 'onLine'], false], 0, 1] })
      // #95: 기준망은 노선색 반투명 대신 테마 회색 단색, 차선 오프셋·기존 역 원 없음.
      for (const id of ['card-unassigned', 'card-tracks', 'card-lines']) {
        const paint = instance.layers.get(id)!.paint
        expect(paint['line-color']).toBe(CARD_BASELINE_GRAY[theme])
        expect(paint).not.toHaveProperty('line-opacity')
        expect(paint).not.toHaveProperty('line-offset')
      }
      expect(instance.layers.get('card-lines')!.paint['line-width']).toBe(CARD_BASELINE_WIDTH)
      expect(instance.layers.get('card-unassigned')!.paint['line-width']).toBeLessThan(CARD_BASELINE_WIDTH)
      expect(instance.layers.has('card-baseline-stations')).toBe(false)
      expect(instance.sources.has('card-baseline-points')).toBe(false)
      expect(instance.layers.get('card-stations')!.paint).toMatchObject({ 'circle-radius': CARD_STATION_RADIUS, 'circle-stroke-width': STATION_STROKE_WIDTH })
      expect(instance.layers.has('card-station-casing')).toBe(false)
      expect(instance.remove).toHaveBeenCalledOnce()
      expect(document.querySelector('[aria-hidden="true"]')).toBeNull()
    }
  })
}
