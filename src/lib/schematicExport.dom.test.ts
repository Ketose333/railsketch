// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { exportRouteImage } from './routeImageExport'
import type { ExportRequest } from './routeImageExport'
import { drawSchematicCard } from './schematicImage'
import { SCHEMATIC_ATTRIBUTION } from './diagramDraw'

vi.mock('./schematicImage', async importOriginal => ({ ...await importOriginal<typeof import('./schematicImage')>(), drawSchematicCard: vi.fn() }))
vi.mock('./svgFonts', () => ({ embedSvgFonts: vi.fn(async () => []) }))
vi.mock('./svgRaster', () => ({ drawSvgRaster: vi.fn(async () => {}) }))
afterEach(() => vi.restoreAllMocks())

describe('schematic PNG export (#75)', () => {
  it('creates PNG without map fetch and counts only on-line stations', async () => {
    const fetcher = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('타일 요청 금지'))
    const ctx = { font: '', setTransform: vi.fn(), drawImage: vi.fn(), measureText: (text: string) => ({ width: [...text].length * 12 }) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['PNG'], { type: 'image/png' })))
    const request: ExportRequest = { mode: 'schematic', preset: 'x', viewport: { width: 1366, height: 768 }, includeBaseline: false, includeScenarioName: true, soloLineId: 'hidden', theme: 'light', visible: { operating: false, construction: false, approved: false, basic_plan: false, network_plan: false, concept: false }, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, scenario: { schemaVersion: 1, id: 's', name: '시나리오', updatedAt: '', dataVersion: '', routes: [{ id: 'r', name: '시험', geometry: { type: 'LineString', coordinates: [[127, 37], [128, 38]] }, stations: [
      { id: '1', name: '첫 역', coordinate: [127, 37], along: { segment: 0, t: 0 } },
      { id: '2', name: '끝 역', coordinate: [128, 38], along: { segment: 0, t: 1 } },
      { id: '3', name: '선 밖 역', coordinate: [127, 38] },
    ] }] } }
    const output = await exportRouteImage(request)
    expect(output.blob.type).toBe('image/png')
    expect(output.filename).toBe('railsketch-시험-노선도-1200x675.png')
    expect(fetcher).not.toHaveBeenCalled()
    expect(drawSchematicCard).toHaveBeenCalledWith(expect.objectContaining({ serialize: expect.any(Function) }), expect.anything(), expect.objectContaining({ stationCount: 2 }), 'light', expect.objectContaining({ excluded: 1 }))
    expect(drawSchematicCard).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ color: '#004A85' }), 'light', expect.anything())
    for (const color of ['#ffffff', '#12151c', '#f43f5e']) {
      request.scenario.routes[0].color = color
      await exportRouteImage(request)
      expect(drawSchematicCard).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), expect.objectContaining({ color }), 'light', expect.objectContaining({ excluded: 1 }))
    }
    const station = { name: '용산', coordinate: [126.964, 37.53] as [number, number], sourceName: '공식 자료', sourceUrl: 'https://info.korail.com', sourceDate: null }
    request.scenario.routes[0].stations[0].connectsToStationId = 'kr15041487-korail-gyeongui-jungang-main-용산'
    request.baseline.stations = [
      { ...station, id: 'kr15041300-seoul-metro-1-용산', lineIds: ['seoul-metro-1'] },
      { ...station, id: 'kr15041487-korail-gyeongui-jungang-main-용산', lineIds: ['korail-gyeongui-jungang-main'] },
    ]
    request.baseline.lines = [
      { id: 'seoul-metro-1', name: '1호선', mode: 'urban', geometry: null, geometryQuality: 'unknown', status: 'operating', sourceName: '공식 자료', sourceUrl: 'https://info.korail.com', sourceDate: null, verifiedAt: '', note: '' },
      { id: 'korail-gyeongui-jungang-main', name: '경의중앙선', mode: 'regional', geometry: null, geometryQuality: 'unknown', status: 'operating', sourceName: '공식 자료', sourceUrl: 'https://info.korail.com', sourceDate: null, verifiedAt: '', note: '' },
    ]
    await exportRouteImage(request)
    const diagram = vi.mocked(drawSchematicCard).mock.calls.at(-1)![4]
    expect(diagram.stops[0].marks.map(mark => mark.lineId)).toEqual(['korail-gyeongui-jungang-main', 'seoul-metro-1'])
    expect(request.scenario.routes[0].stations[0].connectsToStationId).toBe('kr15041487-korail-gyeongui-jungang-main-용산')
    expect(SCHEMATIC_ATTRIBUTION).toContain('© OpenStreetMap contributors')
    expect(SCHEMATIC_ATTRIBUTION).not.toMatch(/completeness|draft/)
  })
})

describe('schematic export virtual interchanges (#76)', () => {
  it('passes the other scenario routes to the single-route diagram', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('타일 요청 금지'))
    const ctx = { font: '', setTransform: vi.fn(), drawImage: vi.fn(), measureText: (text: string) => ({ width: [...text].length * 12 }) }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['PNG'], { type: 'image/png' })))
    const line = (id: string, name: string, color: string) => ({ id, name, color, geometry: { type: 'LineString' as const, coordinates: [[127, 37], [128, 38]] as [number, number][] }, stations: [
      { id: `${id}1`, name: `${name} 첫 역`, coordinate: [127, 37] as [number, number], along: { segment: 0, t: 0 }, interchangeId: 'x1' },
      { id: `${id}2`, name: `${name} 끝 역`, coordinate: [128, 38] as [number, number], along: { segment: 0, t: 1 } },
    ] })
    const request: ExportRequest = { mode: 'schematic', preset: 'x', viewport: { width: 1366, height: 768 }, includeBaseline: false, includeScenarioName: true, soloLineId: 'hidden', theme: 'light', visible: { operating: false, construction: false, approved: false, basic_plan: false, network_plan: false, concept: false }, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null },
      scenario: { schemaVersion: 1, id: 's', name: '시나리오', updatedAt: '', dataVersion: '', routes: [line('a', '가', '#0b8f6a'), line('b', '나선', '#c2185b')] } }
    await exportRouteImage(request)
    const diagram = vi.mocked(drawSchematicCard).mock.calls.at(-1)![4]
    expect(diagram.stops[0].marks.map(mark => [mark.text, mark.color])).toEqual([['나선', '#c2185b']])
  })
})
