// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Coordinate } from '../types'
import { blankScenario } from '../lib/scenario'
import { ANCHOR_MARKER_ID, anchorMarkerImage } from '../lib/anchorMarker'
import { setSegmentShape } from '../lib/alignment'
import { reconcileInterchanges } from '../lib/interchanges'
import { editSectionKey } from '../lib/mapFeatures'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
type Hit = { layer: { id: string }; properties: { kind: string; index: number; inactive?: boolean; routeId?: string; stationId?: string; handle?: number; section?: string }; geometry: { type: string; coordinates: Coordinate } }
type Mouse = { point: { x: number; y: number }; lngLat: { lng: number; lat: number }; originalEvent: { button: number; shiftKey: boolean }; preventDefault: () => void }
let instance: FakeMap
class FakeMap {
  handlers = new Map<string, (event: Mouse) => void>()
  sources = new Map<string, { setData: ReturnType<typeof vi.fn> }>()
  layers = new Map<string, { id: string; type?: string; paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown }>()
  images = new Map<string, ReturnType<typeof anchorMarkerImage>>()
  addImage = vi.fn((id: string, image: ReturnType<typeof anchorMarkerImage>, _options: { pixelRatio: number }) => { this.images.set(id, image) })
  updateImage = vi.fn((id: string, image: ReturnType<typeof anchorMarkerImage>) => { this.images.set(id, image) })
  points: Hit[] = []
  hasLine = true
  lineId: string | null = null
  dragPan = { enable: vi.fn(), disable: vi.fn() }
  setLayoutProperty = vi.fn()
  setPaintProperty = vi.fn()
  setFilter = vi.fn()
  controls: Array<{ control: unknown; position: string }> = []
  getStyle() { return { layers: [{ id: 'background-name', type: 'symbol', layout: { 'text-field': '{name}', 'icon-image': 'city' } }] } }
  remove = vi.fn()
  constructor() { instance = this }
  on(name: string, handler: (event: Mouse) => void) { this.handlers.set(name, handler) }
  emit(name: string, event: Mouse) { this.handlers.get(name)?.(event) }
  addControl(control: unknown, position: string) { this.controls.push({ control, position }) }
  getSource(id: string) { return this.sources.get(id) }
  addSource(id: string) { this.sources.set(id, { setData: vi.fn() }) }
  addLayer(layer: { id: string; type?: string; paint?: Record<string, unknown>; layout?: Record<string, unknown>; filter?: unknown }) { this.layers.set(layer.id, layer) }
  hasImage(id: string) { return this.images.has(id) }
  getLayer() { return {} }
  project(coordinate: Coordinate) { return { x: coordinate[0], y: coordinate[1] } }
  queryRenderedFeatures(_point: unknown, { layers }: { layers: string[] }) {
    if (layers.includes('vertices')) return this.points
    if (layers.includes('virtual-stations')) return this.points.filter(hit => hit.layer.id.startsWith('virtual-station'))
    if (layers.includes('virtual-line')) return this.hasLine ? [{ properties: { id: this.lineId ?? props.scenario.routes[0].id } }] : []
    return []
  }
}
vi.mock('maplibre-gl', () => ({ Map: FakeMap, setWorkerUrl: vi.fn(), NavigationControl: class Nav {}, AttributionControl: class Attribution {} }))
vi.mock('../lib/theme', async original => ({ ...await original<typeof import('../lib/theme')>(), fetchMapStyle: () => new Promise(() => {}) }))
const { default: MapCanvas, OneLineAttribution } = await import('./MapCanvas')
let root: Root, container: HTMLDivElement, props: ComponentProps<typeof MapCanvas>
const event = (x: number, shiftKey = false, button = 0): Mouse => ({ point: { x, y: 0 }, lngLat: { lng: 127 + x / 1000, lat: 37.5 }, originalEvent: { button, shiftKey }, preventDefault: vi.fn() })
const emit = async (name: string, mouse: Mouse) => act(async () => instance.emit(name, mouse))
beforeEach(async () => {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  const scenario = blankScenario('fixture'); scenario.routes[0].geometry.coordinates = [[127, 37.5], [127.01, 37.5]]
  props = { scenario, selected: null, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, visible: { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }, mode: 'select', selectedLineId: null, selectedExistingStationId: null, theme: 'light', mapRef: { current: null }, onAddVertex: vi.fn(), onAddStation: vi.fn(), onConnect: vi.fn(), onSelect: vi.fn(), onSelectExistingStation: vi.fn(), onDragStart: vi.fn(), onDragEnd: vi.fn(), onDrag: vi.fn(), onMessage: vi.fn() }
  await act(async () => root.render(<MapCanvas {...props}/>))
})
it('places the attribution disclosure beside zoom controls on their left', () => {
  expect(instance.controls.map(({ control, position }) => [(control as { constructor: { name: string } }).constructor.name, position])).toEqual([['Nav', 'bottom-right'], ['OneLineAttribution', 'bottom-right']])
  const style = document.createElement('style')
  style.textContent = readFileSync(`${process.cwd()}/src/style.css`, 'utf8')
  document.head.append(style)
  const controls = document.createElement('div')
  controls.className = 'maplibregl-ctrl-bottom-right'
  controls.innerHTML = '<div class="maplibregl-ctrl maplibregl-ctrl-attrib" data-control="attribution"><button class="maplibregl-ctrl-attrib-button"></button><div class="maplibregl-ctrl-attrib-inner">© OpenStreetMap contributors · ODbL</div></div><div class="maplibregl-ctrl maplibregl-ctrl-group" data-control="zoom"></div>'
  document.body.append(controls)
  const layout = getComputedStyle(controls)
  expect(layout.display).toBe('flex')
  expect(layout.flexDirection).toBe('row')
  expect(layout.alignItems).toBe('flex-end')
  expect(layout.gap).toBe('10px')
  expect(controls.children[0].getAttribute('data-control')).toBe('attribution')
  expect(controls.children[1].getAttribute('data-control')).toBe('zoom')
  const attribution = controls.querySelector<HTMLElement>('.maplibregl-ctrl-attrib')!
  const summary = controls.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-button')!
  const attributionText = controls.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-inner')!
  expect(getComputedStyle(attribution).width).toBe('24px')
  expect(getComputedStyle(attribution).position).toBe('relative')
  expect(getComputedStyle(summary).right).toBe('0px')
  expect(getComputedStyle(attributionText).position).toBe('absolute')
  expect(getComputedStyle(attributionText).right).toBe('calc(100% + 10px)')
  // #104: 확대·축소 버튼은 오른쪽 패널과 패널 바깥 여백(--gap)만큼 떨어진다.
  expect(style.textContent).toMatch(/\.maplibregl-ctrl-bottom-right \{ right: calc\(var\(--gap\) \* 2 \+ var\(--right-w-eff, var\(--right-w\)\)\);/)
  controls.remove(); style.remove()
})
it('renders the editor map credits once on one collapsible line (#101)', () => {
  const element = new OneLineAttribution('<a href="https://openfreemap.org">OpenFreeMap</a> · © OpenStreetMap contributors').onAdd() as HTMLDetailsElement
  expect(element.tagName).toBe('DETAILS')
  expect(element.className).toContain('maplibregl-ctrl-attrib')
  expect(element.querySelector('summary.maplibregl-ctrl-attrib-button')!.getAttribute('aria-label')).toBe('지도 출처')
  expect(element.querySelector('.maplibregl-ctrl-attrib-inner')!.textContent).toBe('OpenFreeMap · © OpenStreetMap contributors')
  element.open = true; element.dispatchEvent(new Event('toggle'))
  expect(element.classList.contains('maplibregl-compact-show')).toBe(true)
  element.open = false; element.dispatchEvent(new Event('toggle'))
  expect(element.classList.contains('maplibregl-compact-show')).toBe(false)
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

it('그리기 도구로 선 위를 누르면 연장 대신 그 구간에 앵커를 삽입한다', async () => {
  const insert = vi.fn()
  await act(async () => root.render(<MapCanvas {...props} mode="draw" onInsertAnchor={insert}/>))
  await emit('click', event(5))
  expect(insert).toHaveBeenCalledWith(0, [127.005, 37.5])
  expect(props.onAddVertex).not.toHaveBeenCalled()
})

it('다른 노선의 역을 누르면 편집 대상으로 선택하거나 명시적으로 환승 연결한다', async () => {
  const select = vi.fn(), connect = vi.fn()
  instance.points = [{ layer: { id: 'virtual-stations' }, properties: { kind: 'station', index: 0, inactive: true, routeId: 'other-route', stationId: 'other-station' }, geometry: { type: 'Point', coordinates: [127, 37.5] } }]
  await act(async () => root.render(<MapCanvas {...props} onSelectVirtualStation={select} onConnectVirtual={connect}/>))
  await emit('click', event(0))
  expect(select).toHaveBeenCalledWith('other-route', 'other-station')
  await act(async () => root.render(<MapCanvas {...props} mode="connect" onSelectVirtualStation={select} onConnectVirtual={connect}/>))
  await emit('click', event(0))
  expect(connect).toHaveBeenCalledWith('other-route', 'other-station')
})

it('노선색 변경 시 연결역·선 밖 역을 포함한 지도 정차역 색을 즉시 갱신한다', async () => {
  props.scenario.routes[0].stations = [
    { id: 'on', name: '연결역', coordinate: [127, 37.5], along: { segment: 0, t: 0 }, connectsToStationId: 'existing' },
    { id: 'off', name: '선 밖 역', coordinate: [127, 37.6] },
  ]
  await emit('style.load', event(0))
  const source = instance.sources.get('scenario-points')!
  const stations = () => (source.setData.mock.lastCall![0] as GeoJSON.FeatureCollection).features.filter(feature => feature.properties?.kind === 'station').map(feature => feature.properties)
  expect(stations()).toMatchObject([{ onLine: true, color: '#004A85' }, { onLine: false, color: '#004A85' }])
  for (const color of ['#ffffff', '#12151c', '#e11d48']) {
    const scenario = { ...props.scenario, routes: [{ ...props.scenario.routes[0], color }] }
    await act(async () => root.render(<MapCanvas {...props} scenario={scenario}/>))
    expect(stations()).toMatchObject([{ onLine: true, color }, { onLine: false, color }])
    expect(instance.layers.get('virtual-stations')!.paint!['circle-stroke-color']).toEqual(['get', 'color'])
    expect(scenario.routes[0].stations[0].connectsToStationId).toBe('existing')
  }
  expect(instance.layers.has('virtual-station-casing')).toBe(false)
  expect(instance.layers.get('virtual-stations')!.paint).toMatchObject({ 'circle-radius': instance.layers.get('existing-stations')!.paint!['circle-radius'], 'circle-stroke-width': instance.layers.get('existing-stations')!.paint!['circle-stroke-width'] })
})

it('역 삭제를 source에 반영하고 선형·사각 앵커·곡선 제어점·상대 노선 역을 보존한다', async () => {
  const coordinate: Coordinate = [127, 37.5]
  const scenario = structuredClone(props.scenario)
  scenario.routes[0] = setSegmentShape({ ...scenario.routes[0], stations: [{ id: 'removed-stop', name: '환승역', coordinate, along: { segment: 0, t: 0 }, interchangeId: 'hub' }] }, 0, 's')
  scenario.routes.push({ id: 'peer-route', name: '상대 노선', color: '#D9485F', geometry: { type: 'LineString', coordinates: [coordinate, [127, 37.51]] }, stations: [{ id: 'peer-stop', name: '환승역', coordinate, along: { segment: 0, t: 0 }, interchangeId: 'hub' }] })
  await act(async () => root.render(<MapCanvas {...props} scenario={scenario} mode="station" selected={{ kind: 'station', index: 0 }}/>))
  await emit('style.load', event(0))
  const data = (source: string) => instance.sources.get(source)!.setData.mock.lastCall![0] as GeoJSON.FeatureCollection
  const geometry = structuredClone(data('scenario-lines'))
  const beforePoints = data('scenario-points').features
  expect(beforePoints.filter(point => point.properties?.kind === 'station')).toHaveLength(2)
  expect(beforePoints.filter(point => point.properties?.kind === 'control')).toHaveLength(2)
  const atAnchor = { ...event(0), point: { x: coordinate[0], y: coordinate[1] }, lngLat: { lng: coordinate[0], lat: coordinate[1] } }
  await emit('mousemove', atAnchor)
  expect(data('edit-preview').features).toHaveLength(1)
  const after = reconcileInterchanges(scenario, { ...scenario, routes: [{ ...scenario.routes[0], stations: [] }, scenario.routes[1]] }, scenario.routes[0].id)
  await act(async () => root.render(<MapCanvas {...props} scenario={after} mode="select" selected={null}/>))
  const remaining = data('scenario-points').features
  expect(remaining.some(point => point.properties?.stationId === 'removed-stop')).toBe(false)
  expect(remaining.filter(point => point.properties?.kind === 'vertex').map(point => point.geometry)).toEqual(beforePoints.filter(point => point.properties?.kind === 'vertex').map(point => point.geometry))
  expect(remaining.filter(point => point.properties?.kind === 'control')).toEqual(beforePoints.filter(point => point.properties?.kind === 'control'))
  expect(remaining.filter(point => point.properties?.kind === 'station').map(point => point.properties)).toMatchObject([{ stationId: 'peer-stop', routeId: 'peer-route', inactive: true, interchange: false }])
  expect(data('scenario-lines')).toEqual(geometry)
  expect(data('edit-preview').features).toHaveLength(0)
  expect(instance.layers.get('vertices')).toMatchObject({ type: 'symbol', layout: { 'icon-image': ANCHOR_MARKER_ID } })
  expect(instance.layers.get('virtual-stations')!.type).toBe('circle')
  expect(instance.setFilter).toHaveBeenLastCalledWith('existing-station-labels', expect.any(Array))
  await emit('mousemove', atAnchor)
  await emit('click', atAnchor)
  expect(data('edit-preview').features).toHaveLength(0)
  expect(props.onAddStation).not.toHaveBeenCalled()
})

it('활성 노선과 색을 바꿀 때 고정 사각 아이콘만 갱신하고 스타일 재로드 후 복구한다', async () => {
  await emit('style.load', event(0))
  expect(instance.images.size).toBe(1)
  expect(instance.addImage).toHaveBeenCalledTimes(1)
  expect(instance.addImage).toHaveBeenCalledWith(ANCHOR_MARKER_ID, expect.any(Object), { pixelRatio: 2 })
  const firstId = props.scenario.routes[0].id
  const next = structuredClone(props.scenario)
  next.routes.push({ id: 'red-route', name: '빨강 노선', color: '#D9485F', geometry: { type: 'LineString', coordinates: [[127, 37.5], [127.01, 37.51]] }, stations: [] })
  await act(async () => root.render(<MapCanvas {...props} scenario={next}/>))
  expect(instance.updateImage).not.toHaveBeenCalled()
  const switched = { ...next, routes: next.routes.slice().reverse() }
  await act(async () => root.render(<MapCanvas {...props} scenario={switched}/>))
  expect(instance.updateImage).toHaveBeenCalledTimes(1)
  const pixel = () => {
    const image = instance.images.get(ANCHOR_MARKER_ID)!, offset = (2 * image.width + 2) * 4
    return [...image.data.slice(offset, offset + 4)]
  }
  expect(pixel()).toEqual([217, 72, 95, 255])
  const recolored = { ...switched, routes: [{ ...switched.routes[0], color: '#168A68' }, switched.routes[1]] }
  await act(async () => root.render(<MapCanvas {...props} scenario={recolored}/>))
  expect(instance.updateImage).toHaveBeenCalledTimes(2)
  expect(pixel()).toEqual([22, 138, 104, 255])
  await act(async () => root.render(<MapCanvas {...props} scenario={recolored} selected={{ kind: 'vertex', index: 0 }}/>))
  expect(instance.updateImage).toHaveBeenCalledTimes(2)
  expect(instance.images.size).toBe(1)
  instance.sources.clear(); instance.layers.clear(); instance.images.clear()
  await emit('style.load', event(0))
  expect(instance.addImage).toHaveBeenCalledTimes(2)
  expect(instance.images.size).toBe(1)
  expect(pixel()).toEqual([22, 138, 104, 255])
  expect(instance.layers.get('vertices')).toMatchObject({ type: 'symbol', layout: { 'icon-ignore-placement': true, 'icon-allow-overlap': true } })
  const points = instance.sources.get('scenario-points')!.setData.mock.lastCall![0] as GeoJSON.FeatureCollection
  expect(points.features.filter(point => point.properties?.kind === 'vertex').every(point => point.properties?.color === '#168A68')).toBe(true)
  expect(props.scenario.routes[0].id).toBe(firstId)
})

it('단독 노선 보기의 기준역 선택 강조점도 단독 노선 선로 범위를 쓴다', async () => {
  const source: Coordinate = [127, 37.5]
  props = {
    ...props,
    soloLineId: 'solo-line',
    selectedExistingStationId: 'shared-station',
    baseline: {
      coverage: null,
      lines: [
        { id: 'solo-line', name: '단독 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', trackSegmentIds: ['solo-track'], sourceName: 'test', sourceUrl: 'https://example.org', sourceDate: "2026-01-01", verifiedAt: '2026-01-01', note: '' },
        { id: 'other-line', name: '다른 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', trackSegmentIds: ['other-track'], sourceName: 'test', sourceUrl: 'https://example.org', sourceDate: "2026-01-01", verifiedAt: '2026-01-01', note: '' },
      ],
      stations: [{ id: 'shared-station', name: '충주역', lineIds: ['solo-line', 'other-line'], coordinate: source, sourceName: 'test', sourceUrl: 'https://example.org', sourceDate: "2026-01-01" }],
      tracks: [
        { id: 'solo-track', geometry: { type: 'LineString', coordinates: [[127.001, 37.5], [127.002, 37.5]] }, railway: 'rail', osmWayId: 1, sourceName: 'OSM', sourceUrl: 'https://example.org/1', sourceDate: "2026-01-01" },
        { id: 'other-track', geometry: { type: 'LineString', coordinates: [[127.0001, 37.5], [127.0002, 37.5]] }, railway: 'rail', osmWayId: 2, sourceName: 'OSM', sourceUrl: 'https://example.org/2', sourceDate: "2026-01-01" },
      ],
      error: null,
    },
  }
  await act(async () => root.render(<MapCanvas {...props}/>))
  await emit('style.load', event(0))
  const marker = instance.sources.get('selected-existing-point')!.setData.mock.lastCall![0] as GeoJSON.FeatureCollection
  expect((marker.features[0].geometry as GeoJSON.Point).coordinates).toEqual([127.001, 37.5])
})

it('3px 미만 몸통 움직임은 구간 클릭이고 undo 드래그 콜백은 시작하지 않는다', async () => {
  await emit('mousedown', event(0)); await emit('mousemove', event(2)); await emit('mouseup', event(2)); await emit('click', event(2))
  expect(props.onDragStart).not.toHaveBeenCalled()
  expect(props.onDrag).not.toHaveBeenCalled()
  expect(props.onSelect).toHaveBeenLastCalledWith({ kind: 'segment', index: 0 })
})
it('몸통 드래그는 시작 좌표를 유지하고 mouseup 뒤 click을 한 번만 억제한다', async () => {
  await emit('mousedown', event(0)); await emit('mousemove', event(3)); await emit('mousemove', event(8)); await emit('mouseup', event(8)); await emit('click', event(8))
  expect(props.onDragStart).toHaveBeenCalledTimes(1)
  expect(props.onDrag).toHaveBeenLastCalledWith({ kind: 'route', origin: [127, 37.5] }, [127.008, 37.5], expect.any(Function))
  expect(props.onSelect).not.toHaveBeenCalled()
  await emit('mousedown', event(0)); await emit('mouseup', event(0)); await emit('click', event(0))
  expect(props.onSelect).toHaveBeenCalledWith({ kind: 'segment', index: 0 })
})
it('노선·구간을 바꾼 직후 지도에 남은 이전 구간의 편집점은 끌지 않는다(#99 2단계)', async () => {
  instance.points = [{ layer: { id: 'vertices' }, properties: { kind: 'vertex', index: 0, section: 'other-route:' }, geometry: { type: 'Point', coordinates: [0, 0] } }]
  await emit('mousedown', event(0)); await emit('mousemove', event(8)); await emit('mouseup', event(8))
  expect(props.onSelect).not.toHaveBeenCalledWith({ kind: 'vertex', index: 0 })
  expect(props.onDrag).not.toHaveBeenCalledWith({ kind: 'vertex', index: 0 }, expect.anything(), expect.anything())
})
it('겹친 역을 바로 끌 수 있고 Shift 드래그는 앵커를 잡는다', async () => {
  instance.points = ['virtual-station-hit', 'vertices'].map(id => ({ layer: { id }, properties: { kind: id === 'vertices' ? 'vertex' : 'station', index: 0, section: editSectionKey(props.scenario) }, geometry: { type: 'Point', coordinates: [0, 0] } }))
  await emit('mousedown', event(0)); await emit('mousemove', event(3)); await emit('mouseup', event(3))
  expect(props.onDrag).toHaveBeenLastCalledWith({ kind: 'station', index: 0 }, [127.003, 37.5], expect.any(Function))
  await emit('mousedown', event(0, true)); await emit('mousemove', event(3, true)); await emit('mouseup', event(3, true))
  expect(props.onDrag).toHaveBeenLastCalledWith({ kind: 'vertex', index: 0 }, [127.003, 37.5], expect.any(Function))
})
it('우클릭이나 선택 도구 밖에서는 노선 드래그를 시작하지 않는다', async () => {
  await emit('mousedown', event(0, false, 2)); await emit('mousemove', event(8)); await emit('mouseup', event(8))
  expect(props.onDragStart).not.toHaveBeenCalled()
  await act(async () => root.render(<MapCanvas {...props} mode="draw"/>))
  await emit('mousedown', event(0)); await emit('mousemove', event(8)); await emit('mouseup', event(8))
  expect(props.onDragStart).not.toHaveBeenCalled()
})

it('선택 역명은 가상·기준망 선택을 함께 유지하고 숨김/테마 재로드를 복구한다', async () => {
  await act(async () => root.render(<MapCanvas {...props} stationNameMode="selected" selected={{ kind: 'station', index: 2 }}/>))
  await emit('style.load', event(0))
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('virtual-station-labels', 'visibility', 'none')
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('selected-virtual-station-label', 'visibility', 'visible')
  expect(instance.setFilter).toHaveBeenCalledWith('selected-virtual-station-label', ['all', ['==', ['get', 'kind'], 'station'], ['!=', ['get', 'inactive'], true], ['==', ['get', 'index'], 2]])
  await act(async () => root.render(<MapCanvas {...props} stationNameMode="hidden"/>))
  await emit('style.load', event(0))
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('background-name', 'text-field', '')
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('selected-existing-station-label', 'visibility', 'none')
  await act(async () => root.render(<MapCanvas {...props} stationNameMode="all"/>))
  await emit('style.load', event(0))
  expect(instance.setLayoutProperty).toHaveBeenLastCalledWith('background-name', 'text-field', '{name}')
})
it('감상용 보기에서는 선과 역을 남기고 클릭/드래그 편집을 차단한다', async () => {
  await act(async () => root.render(<MapCanvas {...props} viewing mode="draw"/>))
  await emit('style.load', event(0))
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('vertices', 'visibility', 'none')
  expect(instance.setLayoutProperty).toHaveBeenCalledWith('selected-virtual-segment', 'visibility', 'none')
  await emit('mousedown', event(0)); await emit('mousemove', event(8)); await emit('click', event(8))
  expect(props.onAddVertex).not.toHaveBeenCalled(); expect(props.onDragStart).not.toHaveBeenCalled()
  await act(async () => root.render(<MapCanvas {...props} viewing={false} mode="draw"/>))
  await emit('click', event(8)); expect(props.onAddVertex).toHaveBeenCalled()
})
it('드래그 도중 blur는 종료하고 다음 제스처의 편집을 막지 않는다', async () => {
  await emit('mousedown', event(0)); await emit('mousemove', event(8))
  await act(async () => window.dispatchEvent(new Event('blur')))
  expect(props.onDragEnd).toHaveBeenCalledTimes(1)
  expect(instance.dragPan.enable).toHaveBeenCalled()
  await emit('mousedown', event(0)); await emit('mousemove', event(8)); expect(props.onDragStart).toHaveBeenCalledTimes(2)
})
it('비활성 가상노선의 몸통과 역은 편집 드래그를 시작하지 않는다', async () => {
  instance.lineId = 'inactive'; instance.points = [{ layer: { id: 'virtual-station-hit' }, properties: { kind: 'station', index: 0, inactive: true }, geometry: { type: 'Point', coordinates: [0, 0] } }]
  await emit('mousedown', event(0)); await emit('mousemove', event(8)); await emit('mouseup', event(8)); await emit('click', event(8))
  expect(props.onDragStart).not.toHaveBeenCalled(); expect(props.onDrag).not.toHaveBeenCalled()
  expect(props.onSelect).not.toHaveBeenCalledWith({ kind: 'segment', index: 0 })
})
