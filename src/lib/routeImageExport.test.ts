import { describe, expect, it } from 'vitest'
import type { LayerSpecification, Map as MapInstance, StyleSpecification } from 'maplibre-gl'
import type { Scenario } from '../types'
import { addCardOverlay, cardBaseStyle, cardMapPadding, cardMapStationData } from './routeImageExport'

const sharedScenario: Scenario = { schemaVersion: 1, id: 's', name: '환승망', updatedAt: '', dataVersion: 'x', routes: [
  { id: 'a', name: 'A', color: '#ff0011', geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37]] }, stations: [
    { id: 'A0', name: '시청', coordinate: [127, 37], interchangeId: 'city-hall', along: { segment: 0, t: 0 } },
    { id: 'A1', name: '시청', coordinate: [127, 37] },
    { id: 'A2', name: '동쪽', coordinate: [127.1, 37], along: { segment: 0, t: 1 } },
  ] },
  { id: 'b', name: 'B', color: '#0011ff', geometry: { type: 'LineString', coordinates: [[127, 37], [127, 37.1]] }, stations: [
    { id: 'B0', name: '시청', coordinate: [127, 37], interchangeId: 'city-hall', along: { segment: 0, t: 0 } },
    { id: 'B1', name: '시청', coordinate: [127, 37] },
    { id: 'B2', name: '북쪽', coordinate: [127, 37.1], along: { segment: 0, t: 1 } },
  ] },
] }

describe('whole network map shared stations', () => {
  it('uses one shared-group feature, project coordinate and label while preserving unrelated namesakes at the same point', () => {
    const before = JSON.stringify(sharedScenario)
    const data = cardMapStationData(sharedScenario, 'network')
    expect(data.features.features).toHaveLength(5)
    expect(data.stations).toHaveLength(5)
    expect(data.features.features.filter(feature => feature.properties?.interchangeId === 'city-hall')).toHaveLength(1)
    expect(data.features.features.filter(feature => feature.properties?.name === '시청')).toHaveLength(3)
    expect(data.stations.filter(station => station.name === '시청')).toHaveLength(3)
    data.features.features.forEach((feature, index) => {
      expect(feature.geometry).toEqual({ type: 'Point', coordinates: data.stations[index].coordinate })
      expect(feature.properties?.name).toBe(data.stations[index].name)
    })
    expect(JSON.stringify(sharedScenario)).toBe(before)
  })

  it('preserves the selected route distribution and selects labels by the original active-route station index', () => {
    const selectedScope = cardMapStationData(sharedScenario, 'route', 1)
    expect(selectedScope.features.features).toHaveLength(3)
    expect(selectedScope.features.features.every(feature => feature.properties?.routeId === 'a')).toBe(true)
    expect(selectedScope.stations.map(station => station.selected)).toEqual([false, true, false])
    const activeB = { ...sharedScenario, routes: sharedScenario.routes.slice().reverse() }
    const complete = cardMapStationData(activeB, 'network', 1)
    expect(complete.stations.map(station => station.selected)).toEqual([false, true, false, false, false])
    expect(complete.features.features[1].properties?.stationId).toBe('B1')
    expect(complete.features.features[0].properties?.interchangeId).toBe('city-hall')
    const selectedShared = cardMapStationData(activeB, 'network', 0)
    expect(selectedShared.stations.filter(station => station.selected)).toHaveLength(1)
    expect(selectedShared.features.features[0].properties?.stationId).toBe('B0')
  })

  it.each(['dark', 'light'] as const)('draws explicit transfer rings outside the normal station circles in the %s theme', theme => {
    const layers: LayerSpecification[] = []
    const sources = new Map<string, GeoJSON.FeatureCollection>()
    const map = {
      addSource(id: string, source: { data: GeoJSON.FeatureCollection }) { sources.set(id, source.data) },
      addLayer(layer: LayerSpecification) { layers.push(layer) },
      getSource(id: string) { return { setData(data: GeoJSON.FeatureCollection) { sources.set(id, data) } } },
    } as unknown as MapInstance
    const stationData = cardMapStationData(sharedScenario, 'network')
    const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
    addCardOverlay(map, { theme, includeBaseline: false, baselineLines: empty, baselinePoints: empty, route: empty, stations: stationData.features })
    const ring = layers.find(layer => layer.id === 'card-transfer-ring')!
    const normal = layers.find(layer => layer.id === 'card-stations')!
    expect(ring.type).toBe('circle')
    if (ring.type !== 'circle' || normal.type !== 'circle') throw Error('station layers must be circles')
    // #93 노선도 문법: 환승은 흰 원+검은 테(따로 그림), 일반역은 흰 원+노선색 테. 환승 위에 일반 원을 겹치지 않는다.
    expect(ring.filter).toEqual(['==', ['get', 'linked'], true])
    expect(normal.filter).toEqual(['==', ['get', 'linked'], false])
    expect(Number(ring.paint?.['circle-radius'])).toBeGreaterThan(Number(normal.paint?.['circle-radius']))
    expect(ring.paint).toMatchObject({ 'circle-color': '#ffffff', 'circle-stroke-color': '#000000', 'circle-opacity': ['case', ['==', ['get', 'onLine'], false], 0, 1] })
    expect(Number(ring.paint?.['circle-stroke-width'])).toBeGreaterThanOrEqual(3)
    expect(normal.paint).toMatchObject({ 'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'color'] })
    const halo = layers.find(layer => layer.id === 'card-transfer-halo')
    if (theme === 'dark') {
      expect(halo?.type === 'circle' && halo.paint).toMatchObject({ 'circle-stroke-color': '#ffffff', 'circle-opacity': 0 })
      expect(layers.indexOf(halo!)).toBeLessThan(layers.indexOf(ring))
    } else expect(halo).toBeUndefined()
    expect(sources.get('card-stations')?.features).toHaveLength(5)
    expect(sources.get('card-stations')?.features.filter(feature => feature.properties?.linked === true)).toHaveLength(1)
    expect(stationData.stations.filter(station => station.linked)).toHaveLength(1)
  })
})

describe('route image map capture settings (#65)', () => {
  it('leaves room for end-station labels around the fitted route', () => {
    expect(cardMapPadding(100)).toEqual({ top: 24, right: 24, bottom: 38, left: 24 })
    expect(cardMapPadding(300)).toEqual({ top: 42, right: 42, bottom: 56, left: 42 })
    expect(cardMapPadding(2000).top).toBe(72)
  })
  it('drops only large place names from the card basemap without changing the source style', () => {
    const style = { version: 8, sources: {}, layers: [
      { id: 'background', type: 'background' }, { id: 'place_city', type: 'symbol', source: 'x' }, { id: 'label_state', type: 'symbol', source: 'x' },
      { id: 'label_town', type: 'symbol', source: 'x' }, { id: 'highway-name-major', type: 'symbol', source: 'x' }, { id: 'water_name', type: 'symbol', source: 'x' },
    ] } as unknown as StyleSpecification
    expect(cardBaseStyle(style).layers.map(layer => layer.id)).toEqual(['background', 'label_town', 'highway-name-major', 'water_name'])
    expect(style.layers).toHaveLength(6)
  })
})

describe('export deadline and cancel (#65)', () => {
  const never = () => new Promise<never>(() => {})
  it('rejects a hung step as soon as the signal is aborted, as a cancel', async () => {
    const { abortable, isCancelled } = await import('./routeImageExport')
    const controller = new AbortController()
    const pending = abortable(never(), controller.signal)
    controller.abort()
    const error = await pending.catch(value => value)
    expect(isCancelled(error)).toBe(true)
  })
  it('turns a deadline into a timeout message, not a cancel', async () => {
    const { withDeadline, isCancelled, EXPORT_DEADLINE_MESSAGE } = await import('./routeImageExport')
    let seen: AbortSignal | null = null
    const error = await withDeadline(signal => { seen = signal; return never() }, 20).catch(value => value)
    expect(error.message).toBe(EXPORT_DEADLINE_MESSAGE)
    expect(isCancelled(error)).toBe(false)
    expect(seen!.aborted).toBe(true)
  })
  it('passes through a result that finishes in time', async () => {
    const { withDeadline } = await import('./routeImageExport')
    await expect(withDeadline(async () => 'ok', 1000)).resolves.toBe('ok')
  })
  it('stops an export waiting on the map style when cancelled and forwards the signal to fetch', async () => {
    const { exportRouteImage, isCancelled } = await import('./routeImageExport')
    const signals: (AbortSignal | null | undefined)[] = []
    const original = globalThis.fetch
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => { signals.push(init?.signal); return never() }) as typeof fetch
    try {
      const controller = new AbortController()
      const scenario = { schemaVersion: 1 as const, id: 's', name: 's', updatedAt: '', dataVersion: 'x', routes: [{ id: 'r', name: '노선', geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.1, 37.1]] as [number, number][] }, stations: [] }] }
      const pending = exportRouteImage({ scenario, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }, soloLineId: null, theme: 'dark', preset: 'x', viewport: { width: 1, height: 1 }, includeBaseline: true, includeScenarioName: false }, controller.signal)
      await new Promise(resolve => setTimeout(resolve, 5))
      controller.abort()
      expect(isCancelled(await pending.catch(value => value))).toBe(true)
      expect(signals[0]).toBe(controller.signal)
    } finally { globalThis.fetch = original }
  })
  it('maps capture CSS points onto the captured image pixels', async () => {
    const { mapPointToImage } = await import('./routeImageExport')
    expect(mapPointToImage({ x: 100, y: 50 }, { width: 600, height: 240 }, { width: 1080, height: 432 })).toEqual({ x: 180, y: 90 })
  })
  it('projects onto the circle center when the pixel ratio is fractional (#69)', async () => {
    const { mapPointToImage, canvasCssSize } = await import('./routeImageExport')
    // 카드 지도 칸 1000x700, 배율 1.37: CSS 729.93x510.95 는 소수라 브라우저는 730x511 로 레이아웃하고 캔버스는 올림해 1001x700 이 된다.
    const size = { width: 1000, height: 700 }, ratio = 1.37
    const canvas = { width: Math.ceil(730 * ratio), height: Math.ceil(511 * ratio) }
    const css = canvasCssSize(canvas, ratio, { width: size.width / ratio, height: size.height / ratio })
    for (const point of [{ x: 0, y: 0 }, { x: 365, y: 255.5 }, { x: 730, y: 511 }, { x: 123.4, y: 456.7 }]) {
      // 지도는 이 점의 원을 캔버스 (point * ratio) px 에 그리고, 카드는 캔버스를 size 로 늘여 그린다.
      const circle = { x: point.x * ratio * size.width / canvas.width, y: point.y * ratio * size.height / canvas.height }
      const label = mapPointToImage(point, css, size)
      expect(label.x).toBeCloseTo(circle.x, 9)
      expect(label.y).toBeCloseTo(circle.y, 9)
      // 이전 방식(소수 CSS 크기 기준)은 배율만큼 어긋났다.
      const old = mapPointToImage(point, { width: size.width / ratio, height: size.height / ratio }, size)
      if (point.x > 0) expect(Math.abs(old.x - circle.x) + Math.abs(old.y - circle.y)).toBeGreaterThan(0)
    }
    expect(canvasCssSize({ width: 0, height: 0 }, ratio, { width: 5, height: 6 })).toEqual({ width: 5, height: 6 })
  })
})
