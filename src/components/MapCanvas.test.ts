import { describe, expect, it } from 'vitest'
import type { Map as MapInstance } from 'maplibre-gl'
import { addOverlay, pickEditHit } from './MapCanvas'
import { editHandlePaint, lineWidth, RAIL_LINE_LAYOUT, STATION_STROKE_WIDTH, stationCirclePaint, stationLabelLayout, stationLabelPaint, THEME_PAINT, virtualLineWidth, virtualStationCirclePaint } from '../lib/theme'
import { ANCHOR_MARKER_ID } from '../lib/anchorMarker'

type Layer = { id: string; type: string; source: string; paint?: Record<string, unknown>; layout?: Record<string, unknown>; minzoom?: number }
function overlayLayers(theme: 'dark' | 'light') {
  const layers: Layer[] = []
  const sources = new Set<string>()
  const map = { hasImage: () => false, addImage: () => {}, updateImage: () => {}, getSource: (id: string) => sources.has(id) ? {} : undefined, addSource: (id: string) => { sources.add(id) }, addLayer: (layer: Layer) => { layers.push(layer) } }
  addOverlay(map as unknown as MapInstance, theme)
  return new Map(layers.map(layer => [layer.id, layer]))
}

describe('map overlay style sharing (#59)', () => {
  for (const theme of ['dark', 'light'] as const) {
    it(`draws virtual routes like real lines in ${theme} theme`, () => {
      const layers = overlayLayers(theme)
      const width = lineWidth()
      for (const id of ['physical-tracks', 'baseline-lines', 'baseline-lines-planned']) expect(layers.get(id)!.paint!['line-width']).toEqual(width)
      expect(layers.get('virtual-line')!.paint!['line-width']).toEqual(width)
      expect(layers.get('virtual-line')!.paint!['line-width']).toEqual(virtualLineWidth())
      for (const id of ['physical-tracks', 'baseline-lines', 'baseline-lines-planned', 'virtual-line']) expect(layers.get(id)!.layout).toEqual(RAIL_LINE_LAYOUT)
      expect(layers.get('virtual-line')!.paint!['line-color']).toEqual(['get', 'color'])
      expect(layers.get('virtual-casing')!.paint).toMatchObject({ 'line-color': THEME_PAINT[theme].casing, 'line-opacity': THEME_PAINT[theme].casingOpacity })
      expect(layers.get('selected-virtual-segment')!.paint!['line-width']).toEqual(layers.get('selected-tracks')!.paint!['line-width'])
      expect(layers.get('selected-virtual-segment')!.paint!['line-color']).toEqual(['get', 'color'])
      expect(layers.get('selected-virtual-casing')!.paint).toEqual(layers.get('selected-casing')!.paint)
    })

    it(`shows route-colored virtual stops while preserving baseline stations and labels in ${theme} theme`, () => {
      const layers = overlayLayers(theme)
      expect(layers.get('existing-stations')!.paint).toEqual(stationCirclePaint(theme))
      // 선 위·선 밖 역 모두 노선색 테두리, 선 밖 역만 속이 빈 원(#87).
      const virtual = layers.get('virtual-stations')!.paint!
      expect(virtual).toEqual(virtualStationCirclePaint(theme))
      const base = stationCirclePaint(theme)
      for (const key of ['circle-radius', 'circle-color', 'circle-stroke-width'] as const) expect(virtual[key]).toEqual(base[key])
      expect(virtual['circle-opacity']).toEqual(['case', ['==', ['get', 'onLine'], false], 0, 1])
      expect(virtual['circle-stroke-color']).toEqual(['get', 'color'])
      expect(virtual['circle-stroke-width']).toBe(STATION_STROKE_WIDTH)
      expect(layers.has('virtual-station-casing')).toBe(false)
      const label = layers.get('virtual-station-labels')!
      const existingLabel = layers.get('existing-station-labels')!
      expect(layers.get('selected-existing-station')!.paint!['circle-color']).toEqual(['get', 'color'])
      expect(label.type).toBe('symbol')
      expect(label.layout).toEqual(existingLabel.layout)
      expect(label.layout).toEqual(stationLabelLayout())
      expect(label.paint).toEqual(stationLabelPaint(theme))
      expect(label.paint).toEqual(existingLabel.paint)
      expect(label.minzoom).toBe(existingLabel.minzoom)
    })

    it(`keeps edit handles distinct and colored by the route in ${theme} theme`, () => {
      const layers = overlayLayers(theme)
      expect(layers.get('vertices')!.type).toBe('symbol')
      expect(layers.get('vertices')!.layout).toMatchObject({ 'icon-image': ANCHOR_MARKER_ID, 'icon-size': 1, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-pitch-alignment': 'viewport', 'icon-rotation-alignment': 'viewport' })
      expect(layers.get('vertices')!.layout).not.toHaveProperty('text-field')
      expect(layers.get('vertices')!.paint).toBeUndefined()
      expect(layers.get('curve-controls')!.paint).toEqual(editHandlePaint('control'))
      expect(layers.get('vertices')!.paint).not.toEqual(layers.get('virtual-stations')!.paint)
      expect(layers.get('curve-controls')!.paint).not.toEqual(layers.get('virtual-stations')!.paint)
      expect(layers.get('virtual-station-hit')!.paint).toMatchObject({ 'circle-opacity': 0 })
    })
  }
})

describe('겹친 편집 점의 잡기 우선순위 (#69)', () => {
  // 경도 1도 = 화면 1000px 로 투영해 좌표를 화면 px 로 바로 읽는다.
  const project = (coordinate: [number, number]) => ({ x: coordinate[0] * 1000, y: coordinate[1] * 1000 })
  const hit = (id: string, kind: string, x: number, y = 0) => ({ layer: { id }, properties: { kind, index: 0 }, geometry: { type: 'Point', coordinates: [x / 1000, y / 1000] } })
  it('핸들 쪽을 누르면 핸들, 역 쪽을 누르면 역을 잡는다', () => {
    const hits = [hit('virtual-station-hit', 'station', 0), hit('virtual-stations', 'station', 0), hit('curve-controls', 'control', 10)]
    expect(pickEditHit(hits, { x: 9, y: 0 }, project)?.properties.kind).toBe('control')
    expect(pickEditHit(hits, { x: 1, y: 0 }, project)?.properties.kind).toBe('station')
  })
  it('겹친 역을 기본으로 선택하며 Shift로 곡선 손잡이를 선택할 수 있다', () => {
    expect(pickEditHit([hit('virtual-station-hit', 'station', 5), hit('curve-controls', 'control', 5)], { x: 5, y: 0 }, project)?.properties.kind).toBe('station')
    expect(pickEditHit([hit('virtual-station-hit', 'station', 5), hit('curve-controls', 'control', 5.8)], { x: 5, y: 0 }, project)?.properties.kind).toBe('station')
    expect(pickEditHit([hit('virtual-station-hit', 'station', 5), hit('curve-controls', 'control', 5)], { x: 5, y: 0 }, project, true)?.properties.kind).toBe('control')
  })
  it('앵커(꼭짓점)와 핸들이 겹쳐도 가까운 쪽을 잡고, 같은 위치면 핸들이다', () => {
    const hits = [hit('vertices', 'vertex', 0), hit('curve-controls', 'control', 8)]
    expect(pickEditHit(hits, { x: 1, y: 0 }, project)?.properties.kind).toBe('vertex')
    expect(pickEditHit(hits, { x: 8, y: 0 }, project)?.properties.kind).toBe('control')
    expect(pickEditHit([hit('vertices', 'vertex', 3), hit('curve-controls', 'control', 3)], { x: 3, y: 0 }, project)?.properties.kind).toBe('control')
  })
  it('겹친 역을 우선하고 Shift는 동거리 앵커와 손잡이를 우선한다', () => {
    const hits = [hit('virtual-station-hit', 'station', 3), hit('vertices', 'vertex', 3), hit('curve-controls', 'control', 3)]
    expect(pickEditHit(hits.slice(0, 2), { x: 3, y: 0 }, project)?.properties.kind).toBe('station')
    expect(pickEditHit(hits, { x: 3, y: 0 }, project)?.properties.kind).toBe('station')
    expect(pickEditHit(hits, { x: 3, y: 0 }, project, true)?.properties.kind).toBe('control')
    expect(pickEditHit([hit('vertices', 'vertex', 3), hit('virtual-station-hit', 'station', 8)], { x: 3, y: 0 }, project, true)?.properties.kind).toBe('vertex')
  })
  it('후보가 없으면 undefined' , () => expect(pickEditHit([], { x: 0, y: 0 }, project)).toBeUndefined())
})
