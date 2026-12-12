// @vitest-environment jsdom
import { act, useEffect, type ComponentProps } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Coordinate, Scenario } from './types'
import type { DragTarget, Selected } from './components/InspectorPanel'
import { parseScenario } from './lib/scenario'
import { appendAnchor, setSegmentShape } from './lib/alignment'
import { linkInterchange } from './lib/interchanges'
import { MAX_ALIGNMENT_POINTS } from './lib/alignment'
import { planarDistance } from './lib/stationAlong'
import { UNMEASURABLE_MESSAGE } from './lib/stationEditing'
import type { Map as MapInstance } from 'maplibre-gl'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// 지도(MapLibre)는 jsdom 에서 돌릴 수 없어, App 이 지도에 넘기는 props 를 잡아 지도 이벤트를 흉내 낸다(#68).
type MapProps = { scenario: Scenario; selected: Selected; mode: string; soloLineId: string | null; mapRef: { current: MapInstance | null }; onSelectExistingStation: (id: string | null) => void; onAddVertex: (point: Coordinate) => void; onInsertAnchor: (index: number, point: Coordinate) => void; onConnectVirtual: (routeId: string, stationId: string) => void; onSelectVirtualStation: (routeId: string, stationId: string) => void; onAddStation: (point: Coordinate, isNear: (coordinate: Coordinate) => boolean | null) => void; onSelect: (selection: Selected) => void; onConnect: (id: string, name: string) => void; onDragStart: () => void; onDrag: (target: DragTarget, point: Coordinate, near?: (coordinate: Coordinate) => boolean | null) => void; onDragEnd: () => void }
let generator: ComponentProps<typeof import('./components/ProposalDialog').default>
vi.mock('./components/ProposalDialog', () => ({ default: (props: typeof generator) => { generator = props; return null } }))
let operations: ComponentProps<typeof import('./components/OperationsDialog').default>
vi.mock('./components/OperationsDialog', () => ({ default: (props: typeof operations) => { operations = props; return null } }))
let map: MapProps
let mapCanvasMountCount = 0
let roadRequest: { signal: AbortSignal; resolve: (path: Coordinate[]) => void } | null = null
vi.mock('./components/MapCanvas', () => ({ default: (props: MapProps) => { map = props; useEffect(() => { mapCanvasMountCount++ }, []); return null } }))
vi.mock('./lib/baseline', async original => ({ ...await original<typeof import('./lib/baseline')>(), loadBaseline: () => Promise.resolve({ coverage: null, lines: [{ id: 'camera-line', name: '카메라 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', trackSegmentIds: ['camera-track'], sourceName: '시험 자료', sourceUrl: 'https://example.com/line', sourceDate: null, verifiedAt: '2026-10-04', note: '' }], tracks: [{ id: 'camera-track', geometry: { type: 'LineString', coordinates: [[127.042, 37.51], [127.043, 37.51]] }, railway: 'subway', osmWayId: 1, sourceName: '시험 자료', sourceUrl: 'https://example.com/track', sourceDate: '2026-10-04' }], error: null, stations: [
  { id: 'camera-offset', name: '투영 역', coordinate: [127.04, 37.51], lineIds: ['camera-line'], sourceName: '시험 자료', sourceUrl: 'https://example.com/stations', sourceDate: null },
  { id: 'existing-a', name: '기준망 역', coordinate: [127.02, 37.51], lineIds: [], sourceName: '시험 자료', sourceUrl: 'https://example.com/stations', sourceDate: null },
  { id: 'existing-mid', name: '중간 역', coordinate: [127.015, 37.5], lineIds: [], sourceName: '시험 자료', sourceUrl: 'https://example.com/stations', sourceDate: null },
  { id: 'existing-limit', name: '한도 경계 역', coordinate: [127.015005, 37.5], lineIds: [], sourceName: '시험 자료', sourceUrl: 'https://example.com/stations', sourceDate: null },
] }) }))
vi.mock('./lib/storage', async original => ({ ...await original<typeof import('./lib/storage')>(), listScenarios: vi.fn(async () => ({ items: [], skipped: 0 })), saveScenario: vi.fn(async () => {}) }))
vi.mock('./lib/obstacleTiles', async original => {
  const actual = await original<typeof import('./lib/obstacleTiles')>()
  class QuietStore extends actual.ObstacleTileStore { start() {} request() {} }
  return { ...actual, ObstacleTileStore: QuietStore }
})
vi.mock('./lib/roads', async original => ({ ...await original<typeof import('./lib/roads')>(), findRoadPath: (_store: unknown, _a: Coordinate, _b: Coordinate, signal: AbortSignal) => new Promise<Coordinate[]>(resolve => { roadRequest = { signal, resolve } }) }))
const { default: App } = await import('./App')

let container: HTMLDivElement
let root: Root
beforeEach(async () => {
  mapCanvasMountCount = 0
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
  await act(async () => { root.render(<App/>) })
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

const route = () => map.scenario.routes[0]
const ids = () => route().stations.map(station => station.name)
const run = async (fn: () => void) => { await act(async () => { fn() }) }
const undo = async () => run(() => (container.querySelector('button[title="실행 취소"]') as HTMLButtonElement).click())
const A: Coordinate = [127, 37.5], B: Coordinate = [127.01, 37.5]
it('mounts one map canvas for the editor', () => {
  expect(mapCanvasMountCount).toBe(1)
})

it('opens a fresh express comparison, then saves and reopens its questions and baseline without auto-saving', async () => {
  const { saveScenario, listScenarios } = await import('./lib/storage')
  vi.mocked(saveScenario).mockClear()
  await act(async () => root.unmount())
  window.history.replaceState(null, '', '/editor?example=express&keep=1#section')
  root = createRoot(container)
  try {
    await act(async () => root.render(<App/>))
    expect(map.scenario.name).toContain('합성 예제')
    expect(map.scenario.routes[0].stations).toHaveLength(6)
    expect(operations.scenario.id).toBe(map.scenario.id)
    expect(operations.scenario.operationalStudy?.journeys).toHaveLength(3)
    expect(window.location.search).toBe('?keep=1')
    expect(window.location.hash).toBe('#section')
    expect(saveScenario).not.toHaveBeenCalled()
    expect(parseScenario(JSON.parse(JSON.stringify(map.scenario)))).toEqual(map.scenario)
    const original = structuredClone(map.scenario)
    await run(() => operations.onClose())
    vi.mocked(saveScenario).mockImplementationOnce(async item => {
      vi.mocked(listScenarios).mockResolvedValueOnce({ items: [structuredClone(item)], skipped: 0 })
    })
    await run(() => container.querySelector<HTMLButtonElement>('button[title="저장"]')!.click())
    const saved = vi.mocked(saveScenario).mock.calls.at(-1)![0]
    expect(saved.id).toBe(original.id)
    expect(saved.operationalStudy).toEqual(original.operationalStudy)
    await run(() => container.querySelector<HTMLButtonElement>('button[title="파일"]')!.click())
    await run(() => document.querySelector<HTMLButtonElement>('[role="menuitem"][title="작업 열기"]')!.click())
    await run(() => container.querySelector<HTMLButtonElement>('.saved-row button')!.click())
    expect(map.scenario).toEqual(saved)
    await run(() => container.querySelector<HTMLButtonElement>('[aria-label="운행·대안 분석"]')!.click())
    expect(operations.scenario.operationalStudy).toEqual(original.operationalStudy)
  } finally { window.history.replaceState(null, '', '/editor') }
})

it('gives saved work precedence when both entry parameters are present and preserves the saved record', async () => {
  const { saveScenario, listScenarios } = await import('./lib/storage')
  const saved = structuredClone(map.scenario)
  saved.name = '기존 사용자 작업'
  vi.mocked(saveScenario).mockClear()
  await act(async () => root.unmount())
  window.history.replaceState(null, '', '/editor?example=express&open=saved')
  vi.mocked(listScenarios).mockResolvedValueOnce({ items: [saved], skipped: 0 })
  root = createRoot(container)
  try {
    await act(async () => root.render(<App/>))
    expect(map.scenario.name).toBe('새 시나리오')
    expect(container.querySelector('[role="dialog"]')?.textContent).toContain('저장된 작업')
    expect(window.location.search).toBe('')
    expect(saveScenario).not.toHaveBeenCalled()
    await run(() => container.querySelector<HTMLButtonElement>('.saved-row button')!.click())
    expect(map.scenario).toEqual(saved)
  } finally { window.history.replaceState(null, '', '/editor') }
})

it('opens operations for freehand routes and applies one undoable, exportable analysis edit', async () => {
  const open = [...container.querySelectorAll('button')].find(button => button.textContent === '운행·대안 분석')
  expect(open, '분석 진입 버튼').toBeDefined()
  await run(() => open!.click())
  expect(operations.scenario.id).toBe(map.scenario.id)
  const evidence = { sourceName: '공통 검토 가정', sourceUrl: null, baseYear: 2026, note: '' }
  const study = { schemaVersion: 1 as const, conditions: { serviceDate: '2026-10-19', periodStartMinutes: 420, periodEndMinutes: 540, accessMinutes: 5, egressMinutes: 5, transferWalkMinutes: 3, evidence }, profiles: [], snapshots: [] }
  await run(() => operations.onApply(study))
  expect(map.scenario).toHaveProperty('operationalStudy', study)
  expect(parseScenario(JSON.parse(JSON.stringify(map.scenario)))).toEqual(map.scenario)
  await undo()
  expect(map.scenario).not.toHaveProperty('operationalStudy')
  await run(() => container.querySelector<HTMLButtonElement>('button[title="다시 실행"]')!.click())
  expect(map.scenario).toHaveProperty('operationalStudy', study)
  await run(() => operations.onClose())
  expect(container.querySelector('[role="dialog"]')).toBeNull()
})

it('creates, draws, edits, deletes, and restores a practical route from the route list', async () => {
  const addButton = container.querySelector<HTMLButtonElement>('[aria-label="노선 추가"]')!
  expect(addButton.disabled).toBe(false)
  await run(() => addButton.click())
  expect(map.scenario.routes).toHaveLength(2)
  expect(map.mode).toBe('draw')
  expect(route().name).toBe('가상 2호선')

  const west: Coordinate = [127.02, 37.5]
  const center: Coordinate = [127.035, 37.515]
  const east: Coordinate = [127.05, 37.51]
  await run(() => { map.onAddVertex(west); map.onAddVertex(center); map.onAddVertex(east) })
  for (const point of [west, center, east]) {
    await run(() => (container.querySelector('button[title^="역 추가"]') as HTMLButtonElement).click())
    expect(map.mode).toBe('station')
    await run(() => add(point))
    expect(map.mode).toBe('select')
  }
  expect(route().geometry.coordinates).toEqual([west, center, east])
  expect(route().stations.map(station => station.coordinate)).toEqual([west, center, east])

  const routeName = container.querySelectorAll<HTMLInputElement>('.right-panel .field-label input')[1]
  await run(() => inputText(routeName, '서부·도심 연결선'))
  expect(route().name).toBe('서부·도심 연결선')

  await run(() => map.onSelect({ kind: 'station', index: 1 }))
  await run(() => (container.querySelector('[aria-label="선택한 역 삭제"]') as HTMLButtonElement).click())
  expect(route().stations).toHaveLength(2)
  await undo()
  expect(route().stations).toHaveLength(3)

  await run(() => map.onSelect({ kind: 'vertex', index: 1 }))
  await run(() => (container.querySelector('[aria-label="선택한 선형 점 삭제"]') as HTMLButtonElement).click())
  expect(route().geometry.coordinates).toEqual([west, east])
  await undo()
  expect(route().geometry.coordinates).toEqual([west, center, east])

  const addedId = route().id
  await run(() => (container.querySelector('[aria-label="선택한 노선 삭제"]') as HTMLButtonElement).click())
  expect(map.scenario.routes).toHaveLength(1)
  expect(map.scenario.routes.some(item => item.id === addedId)).toBe(false)
  await undo()
  expect(map.scenario.routes.some(item => item.id === addedId)).toBe(true)
  expect(map.scenario.routes.find(item => item.id === addedId)!.stations).toHaveLength(3)
})

it('keeps route selection available while viewing a multi-route scenario', async () => {
  await run(() => (container.querySelector('[aria-label="노선 추가"]') as HTMLButtonElement).click())
  const activeId = route().id
  const otherId = map.scenario.routes.find(item => item.id !== activeId)!.id
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('.map-view-controls button')].find(button => button.textContent === '감상용 보기')!.click())
  expect(container.querySelector('.right-panel')).toBeNull()
  const picker = container.querySelector<HTMLSelectElement>('[aria-label="감상용 노선 선택"]')!
  expect(picker.options).toHaveLength(2)
  await run(() => { picker.value = otherId; picker.dispatchEvent(new Event('change', { bubbles: true })) })
  expect(map.scenario.routes[0].id).toBe(otherId)
  expect(container.querySelector('.map-view-controls button')!.textContent).toBe('편집으로 돌아가기')
})
// 지도 대신 클릭 지점과 선 위 점의 거리(m)로 24px 판정을 흉내 낸다.
const add = (point: Coordinate, metres = 30) => map.onAddStation(point, coordinate => planarDistance(point, coordinate) <= metres)
const inputText = (input: HTMLInputElement, value: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

it('중간 앵커와 S자 두 손잡이를 편집하고 실행 취소로 복구한다', async () => {
  await run(() => { map.onAddVertex(A); map.onAddVertex(B) })
  await run(() => map.onInsertAnchor(0, [127.004, 37.5001]))
  expect(route().alignment!.anchors).toHaveLength(3)
  expect(map.selected).toEqual({ kind: 'vertex', index: 1 })
  await run(() => map.onSelect({ kind: 'segment', index: 1 }))
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('.curve-options button')].find(button => button.textContent === 'S자 곡선')!.click())
  const beforeDrag = structuredClone(route())
  const otherHandle = beforeDrag.alignment!.cubicControls![1]![0]
  await run(() => { map.onDragStart(); map.onDrag({ kind: 'control', index: 1, handle: 1 }, [127.008, 37.498]); map.onDragEnd() })
  expect(route().alignment!.cubicControls![1]![0]).toEqual(otherHandle)
  expect(route().alignment!.cubicControls![1]![1]).toEqual([127.008, 37.498])
  await undo()
  expect(route()).toEqual(beforeDrag)
  expect(parseScenario(JSON.parse(JSON.stringify(map.scenario)))).toEqual(map.scenario)
})

it('역 드래그에서 화면상 가까운 앵커에 붙고 앵커 편집 후에도 정확히 따른다', async () => {
  await run(() => add(A)); await run(() => add(B)); await run(() => add([127.005, 37.5]))
  const id = route().stations.find(station => station.name === '새 역 3')!.id
  const index = route().stations.findIndex(station => station.id === id)
  await run(() => { map.onDragStart(); map.onDrag({ kind: 'station', index }, [127.0099, 37.5001], coordinate => coordinate[0] === B[0]); map.onDragEnd() })
  expect(route().stations.find(station => station.id === id)!.coordinate).toEqual(B)
  expect(route().stations.find(station => station.id === id)!.along).toEqual({ segment: 0, t: 1 })
  const moved: Coordinate = [127.012, 37.503]
  await run(() => { map.onDragStart(); map.onDrag({ kind: 'vertex', index: 1 }, moved); map.onDragEnd() })
  expect(route().stations.find(station => station.id === id)!.coordinate).toEqual(moved)
})

it('두 노선의 역을 환승으로 묶고 이동·이름·undo·노선 삭제를 함께 반영한다', async () => {
  await run(() => add(A)); await run(() => add(B))
  const firstId = route().id, targetId = route().stations[1].id
  await run(() => (container.querySelector('[aria-label="노선 추가"]') as HTMLButtonElement).click())
  await run(() => add([127.005, 37.49])); await run(() => add([127.005, 37.51]))
  const secondId = route().id, sourceId = route().stations[0].id
  await run(() => map.onSelect({ kind: 'station', index: 0 }))
  const picker = container.querySelector<HTMLSelectElement>('[aria-label="환승할 가상 역"]')!
  await run(() => { picker.value = [...picker.options].find(option => option.textContent?.endsWith('· 새 역 2'))!.value; picker.dispatchEvent(new Event('change', { bubbles: true })) })
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('.transfer-actions button')].find(button => button.textContent === '환승역으로 연결')!.click())
  const shared = route().stations.find(station => station.id === sourceId)!
  const counterpart = map.scenario.routes.find(item => item.id === firstId)!.stations.find(station => station.id === targetId)!
  expect(shared.interchangeId).toBeTruthy()
  expect(shared.interchangeId).toBe(counterpart.interchangeId)
  expect(shared.coordinate).toEqual(B)
  expect(container.querySelector<HTMLSelectElement>('[aria-label="환승할 가상 역"]')!.disabled).toBe(true)
  const linked = structuredClone(map.scenario)
  const point: Coordinate = [127.008, 37.504]
  await run(() => { map.onDragStart(); map.onDrag({ kind: 'station', index: route().stations.findIndex(station => station.id === sourceId) }, point); map.onDragEnd() })
  for (const item of map.scenario.routes) {
    expect(item.stations.find(station => station.interchangeId === shared.interchangeId)!.coordinate).toEqual(point)
    expect(item.alignment!.anchors).toContainEqual(point)
  }
  await undo()
  expect(map.scenario).toEqual(linked)
  await run(() => map.onSelect({ kind: 'station', index: route().stations.findIndex(station => station.id === sourceId) }))
  await run(() => inputText(container.querySelector<HTMLInputElement>('.selected-card .field-label input')!, '도심 환승역'))
  expect(map.scenario.routes.every(item => item.stations.some(station => station.name === '도심 환승역'))).toBe(true)
  expect(parseScenario(JSON.parse(JSON.stringify(map.scenario)))).toEqual(map.scenario)
  await run(() => (container.querySelector('[aria-label="선택한 노선 삭제"]') as HTMLButtonElement).click())
  expect(map.scenario.routes.some(item => item.id === secondId)).toBe(false)
  expect(map.scenario.routes[0].stations.every(station => !station.interchangeId)).toBe(true)
})

it('moves the camera to the same display point used for the selected baseline station', async () => {
  const flyTo = vi.fn()
  map.mapRef.current = { flyTo, getZoom: () => 10 } as unknown as MapInstance
  await run(() => map.onSelectExistingStation('camera-offset'))
  expect(flyTo).toHaveBeenCalledWith({ center: [127.042, 37.51], zoom: 13 })
  expect(map.soloLineId).toBeNull()
})

it('Delete without a selection is a no-op, while a selected baseline station receives a read-only message', async () => {
  expect(container.querySelector('.key-hint')!.getAttribute('title')).toContain('선 구간/기준망 역은 삭제 불가 안내')
  const before = map.scenario
  const emptyDelete = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })
  await run(() => window.dispatchEvent(emptyDelete))
  expect(emptyDelete.defaultPrevented).toBe(false)
  expect(map.scenario).toBe(before)
  expect(container.querySelector('.status-toast')).toBeNull()

  await run(() => map.onSelectExistingStation('existing-a'))
  expect(container.querySelector('.existing-detail .delete-scope-note')!.textContent).toBe('기준망 역은 읽기 전용이며 삭제할 수 없습니다.')
  const baselineDelete = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })
  await run(() => window.dispatchEvent(baselineDelete))
  expect(baselineDelete.defaultPrevented).toBe(true)
  expect(map.scenario).toBe(before)
  expect(container.querySelector('.status-toast')!.textContent).toBe('기준망 역은 읽기 전용이며 삭제할 수 없습니다.')
})

it('Inspector and Delete remove only the selected virtual station and leave the route line intact', async () => {
  await run(() => add(A))
  await run(() => add(B))
  const geometry = [...route().geometry.coordinates]
  await run(() => map.onSelect({ kind: 'station', index: 0 }))
  await run(() => (container.querySelector('[aria-label="선택한 역 삭제"]') as HTMLButtonElement).click())
  expect(route().stations).toHaveLength(1)
  expect(route().geometry.coordinates).toEqual(geometry)

  await run(() => map.onSelect({ kind: 'station', index: 0 }))
  const event = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })
  await run(() => window.dispatchEvent(event))
  expect(event.defaultPrevented).toBe(true)
  expect(route().stations).toHaveLength(0)
  expect(route().geometry.coordinates).toEqual(geometry)
})

it('Delete on a line segment shows why an anchor must be selected and preserves the continuous line', async () => {
  await run(() => add(A))
  await run(() => add(B))
  const before = map.scenario
  await run(() => map.onSelect({ kind: 'segment', index: 0 }))
  expect(container.querySelector('.selected-card')!.textContent).toContain('선 구간은 삭제할 수 없습니다.')
  expect(container.querySelector('[aria-label="선택한 역 삭제"]')).toBeNull()
  const event = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })
  await run(() => window.dispatchEvent(event))
  expect(event.defaultPrevented).toBe(true)
  expect(map.scenario).toBe(before)
  expect(container.querySelector('.status-toast')!.textContent).toBe('선 구간은 삭제할 수 없습니다. 선형 점을 선택해 경로를 조정하세요.')
})

it('Delete on a curve handle straightens only its owning curve', async () => {
  await run(() => add(A))
  await run(() => add(B))
  const geometry = [...route().geometry.coordinates]
  await run(() => map.onSelect({ kind: 'segment', index: 0 }))
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('.curve-options button')].find(button => button.textContent === '곡선')!.click())
  expect(route().alignment!.controls[0]).not.toBeNull()
  await run(() => map.onSelect({ kind: 'control', index: 0 }))
  expect(container.querySelector('[aria-label="곡선 해제"]')).toBeTruthy()
  const event = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true })
  await run(() => window.dispatchEvent(event))
  expect(event.defaultPrevented).toBe(true)
  expect(route().alignment!.controls[0]).toBeNull()
  expect(route().geometry.coordinates).toEqual(geometry)
})
const stationNameInput = () => container.querySelector('.selected-card .field-label input') as HTMLInputElement

describe('App 기존 역 연결과 이름 맞추기 (#74)', () => {
  it.each(['지도', '검색'])('%s 연결은 직접 지은 이름도 기준망 이름으로 바꾸고 한 번 undo로 함께 되돌린다', async source => {
    await run(() => add(A))
    await run(() => add(B))
    await run(() => inputText(stationNameInput(), '직접 지은 이름'))
    expect(route().stations[1].name).toBe('직접 지은 이름')
    const before = map.scenario
    await run(() => (container.querySelector('button[aria-keyshortcuts="4 V"]') as HTMLButtonElement).click())
    if (source === '지도') {
      // 콜백 이름과 다른 경우에도 기준망 ID로 조회한 실제 이름을 사용한다.
      await run(() => map.onConnect('existing-a', '오래된 지도 이름'))
    } else {
      await run(() => inputText(container.querySelector('input[type="search"]') as HTMLInputElement, '기준망'))
      const result = [...container.querySelectorAll<HTMLButtonElement>('.station-search-section button')].find(button => button.textContent!.includes('기준망 역'))!
      expect(result).toBeTruthy()
      await run(() => result.click())
    }
    const connected = route().stations[1]
    expect(connected).toEqual({ ...before.routes[0].stations[1], name: '기준망 역', coordinate: [127.02, 37.51], connectsToStationId: 'existing-a' })
    expect(route().alignment!.anchors[route().alignment!.anchors.length - 1]).toEqual([127.02, 37.51])
    expect(route().geometry.coordinates[route().geometry.coordinates.length - 1]).toEqual([127.02, 37.51])
    expect(map.mode).toBe('select')
    expect(container.querySelector('.status-toast')!.textContent).toBe('기존 역 기준망 역에 연결하고 역 이름을 맞췄습니다.')
    await undo()
    expect(map.scenario).toBe(before)
  })

  it('연결 후 이름 편집은 연결을 유지하고 해제는 현재 이름을 유지한다', async () => {
    await run(() => add(A))
    await run(() => add(B))
    await run(() => map.onConnect('existing-a', '기준망 역'))
    await run(() => inputText(stationNameInput(), '바꾼 이름'))
    const edited = route().stations[1]
    expect(edited.name).toBe('바꾼 이름')
    expect(edited.connectsToStationId).toBe('existing-a')
    await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '기존 역 연결 해제')!.click())
    expect(route().stations[1]).toEqual({ id: edited.id, name: '바꾼 이름', coordinate: edited.coordinate, along: edited.along })
  })

  it('기준망에 없는 역 ID는 연결하거나 이름을 바꾸지 않는다', async () => {
    await run(() => add(A))
    const before = map.scenario
    await run(() => map.onConnect('missing', '알 수 없는 역'))
    expect(map.scenario).toBe(before)
    expect(container.querySelector('.status-toast')!.textContent).toBe('기존 역 자료를 찾을 수 없습니다.')
  })

  it('중간 선형 연결로 정차역 순서가 바뀌어도 연결한 역을 선택해 이름을 편집한다', async () => {
    await run(() => add(A))
    await run(() => add(B))
    await run(() => add([127.02, 37.5]))
    const connectedId = route().stations.find(station => station.name === '새 역 2')!.id

    await run(() => map.onSelect({ kind: 'vertex', index: 0 }))
    await run(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true })))
    const connectedIndex = route().stations.findIndex(station => station.id === connectedId)
    expect(route().stations[connectedIndex].along).toBeUndefined()
    expect(connectedIndex).toBeGreaterThan(0)

    await run(() => map.onSelect({ kind: 'station', index: connectedIndex }))
    await run(() => map.onConnect('existing-mid', '중간 역'))

    const reorderedIndex = route().stations.findIndex(station => station.id === connectedId)
    expect(reorderedIndex).not.toBe(connectedIndex)
    expect(map.selected).toEqual({ kind: 'station', index: reorderedIndex })
    expect(route().stations.find(station => station.id === connectedId)).toMatchObject({ id: connectedId, name: '중간 역', connectsToStationId: 'existing-mid', coordinate: [127.015, 37.5] })
    await run(() => inputText(stationNameInput(), '편집된 중간 역'))
    expect(route().stations.find(station => station.id === connectedId)).toMatchObject({ id: connectedId, name: '편집된 중간 역' })
  })

  it('선형 점 한도를 넘는 기준역 연결은 이벤트 예외 대신 오류 안내를 표시한다', async () => {
    const points = Array.from({ length: MAX_ALIGNMENT_POINTS }, (_, index): Coordinate => [127 + index * 0.00001, 37.5])
    const targetRoute = route()
    targetRoute.geometry.coordinates = points
    targetRoute.alignment = { anchors: points, controls: Array.from({ length: points.length - 1 }, () => null) }
    targetRoute.stations = [{ id: 'limit-station', name: '선 밖 역', coordinate: [127.005, 37.6] }]

    await run(() => map.onSelect({ kind: 'station', index: 0 }))
    await expect(run(() => map.onConnect('existing-limit', '오래된 지도 이름'))).resolves.toBeUndefined()

    expect(container.querySelector('.status-toast')!.textContent).toBe('곡선 편집점과 제어점 정보가 올바르지 않습니다.')
    expect(route().stations[0]).toMatchObject({ id: 'limit-station', name: '선 밖 역' })
    expect(route().stations[0].connectsToStationId).toBeUndefined()
  })
})

describe('App station tool and drag on the line (#68)', () => {
  it('draws with the station tool, keeps the tool while extending, and records one undo per click', async () => {
    await run(() => add(A))
    expect(route().stations).toHaveLength(1)
    expect(route().stations[0].along).toBeUndefined()
    await run(() => add(B))
    expect(route().stations.map(station => station.along)).toEqual([{ segment: 0, t: 0 }, { segment: 0, t: 1 }])
    expect(map.mode).toBe('select') // 도구를 고르지 않고 콜백만 불렀으므로 처음 모드 그대로
    const beforeSnap = map.scenario
    await run(() => add([127.005, 37.5001]))
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 2'])
    expect(map.selected).toEqual({ kind: 'station', index: 1 })
    expect(map.mode).toBe('select')
    await undo()
    expect(map.scenario).toBe(beforeSnap)
    await undo()
    expect(route().stations).toHaveLength(1)
    expect(route().alignment!.anchors).toEqual([A])
  })

  it('keeps the station tool after an extension and returns to select after snapping onto the line', async () => {
    await run(() => (container.querySelector('button[aria-keyshortcuts="3 C"]') as HTMLButtonElement).click())
    expect(map.mode).toBe('station')
    await run(() => add(A))
    await run(() => add(B))
    expect(map.mode).toBe('station')
    await run(() => add([127.02, 37.5]))
    expect(map.mode).toBe('station')
    expect(route().alignment!.anchors).toHaveLength(3)
    await run(() => add([127.015, 37.5]))
    expect(map.mode).toBe('select')
  })

  it('adds nothing and explains when the distance to the line cannot be judged', async () => {
    await run(() => add(A))
    await run(() => add(B))
    const before = map.scenario
    await run(() => map.onAddStation([127.005, 37.6], () => null))
    expect(map.scenario).toBe(before)
    expect(container.querySelector('.status-toast')!.textContent).toBe(UNMEASURABLE_MESSAGE)
  })

  it('moves a line station only along the line during a drag, as one undo step', async () => {
    await run(() => add(A))
    await run(() => add(B))
    await run(() => add([127.002, 37.5]))
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 2'])
    const beforeDrag = map.scenario
    // '새 역 3'(배열 1번)을 잡고 끝 쪽으로 끈다. 지도는 드래그 내내 처음 잡은 배열 번호(1)를 넘긴다.
    const target = { kind: 'station' as const, index: 1 }
    await run(() => map.onSelect(target))
    await run(() => { map.onDragStart(); map.onDrag(target, [127.006, 37.5005]) })
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 2'])
    await run(() => map.onDrag(target, [127.0105, 37.5005]))
    // 선 밖으로 끌어도 선 위 가장 가까운 점에 놓이고, 끝 역(t=1)은 움직이지 않는다.
    await run(() => map.onDrag(target, [127.009, 37.501]))
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 2'])
    const dragged = route().stations.find(station => station.name === '새 역 3')!
    expect(dragged.along!.t).toBeCloseTo(0.9, 6)
    expect(route().stations.find(station => station.name === '새 역 2')!.along).toEqual({ segment: 0, t: 1 })
    expect(map.selected).toEqual({ kind: 'station', index: 1 })
    await run(() => map.onDragEnd())
    await undo()
    expect(map.scenario).toBe(beforeDrag)
  })

  it('remaps the selection and keeps moving the same id when the drag reorders stations', async () => {
    await run(() => add(A))
    await run(() => add(B))
    await run(() => add([127.002, 37.5]))
    await run(() => add([127.008, 37.5]))
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 4', '새 역 2'])
    const beforeDrag = map.scenario
    const target = { kind: 'station' as const, index: 1 }
    await run(() => map.onSelect(target))
    await run(() => { map.onDragStart(); map.onDrag(target, [127.009, 37.5]) })
    expect(ids()).toEqual(['새 역 1', '새 역 4', '새 역 3', '새 역 2'])
    expect(map.selected).toEqual({ kind: 'station', index: 2 })
    // 지도는 여전히 index 1 을 넘기지만(이제 '새 역 4' 자리) 계속 '새 역 3' 이 움직여야 한다.
    await run(() => map.onDrag(target, [127.001, 37.5]))
    expect(ids()).toEqual(['새 역 1', '새 역 3', '새 역 4', '새 역 2'])
    expect(route().stations[1].along!.t).toBeCloseTo(0.1, 6)
    expect(route().stations[2].along!.t).toBeCloseTo(0.8, 6)
    expect(map.selected).toEqual({ kind: 'station', index: 1 })
    await run(() => map.onDragEnd())
    await undo()
    expect(map.scenario).toBe(beforeDrag)
  })
})


describe('App 노선 평행 이동 (#73)', () => {
  it('몸통을 여러 번 끌어도 시작 노선에 누적 delta를 적용하고 undo 한 번으로 되돌린다', async () => {
    await run(() => add(A))
    await run(() => add(B))
    const before = map.scenario
    const target: DragTarget = { kind: 'route', origin: [127.005, 37.5] }
    await run(() => { map.onDragStart(); map.onDrag(target, [127.015, 37.51]) })
    await run(() => map.onDrag(target, [127.025, 37.52]))
    expect(route().alignment!.anchors[0][0]).toBeCloseTo(127.02)
    expect(route().alignment!.anchors[0][1]).toBeCloseTo(37.52)
    expect(route().stations[0].coordinate).toEqual(route().alignment!.anchors[0])
    expect(route().stations[0].along).toEqual({ segment: 0, t: 0 })
    const lastValid = map.scenario
    await run(() => map.onDrag(target, [181, 37.52]))
    expect(map.scenario).toBe(lastValid)
    expect(container.querySelector('.status-toast')!.textContent).toContain('지원 범위 밖')
    await run(() => map.onDragEnd())
    await undo()
    expect(map.scenario).toBe(before)
  })

  it('앵커를 끌면 그 위의 along 역이 함께 움직이며 undo 한 번이다', async () => {
    await run(() => add(A))
    await run(() => add(B))
    const before = map.scenario
    const target: DragTarget = { kind: 'vertex', index: 0 }
    await run(() => { map.onDragStart(); map.onDrag(target, [127.001, 37.501]) })
    await run(() => map.onDrag(target, [127.002, 37.502]))
    expect(route().stations[0].coordinate).toEqual([127.002, 37.502])
    expect(route().stations[0].along).toEqual({ segment: 0, t: 0 })
    await run(() => map.onDragEnd())
    await undo()
    expect(map.scenario).toBe(before)
  })
})


it('도로 참고 해제 개수는 시작 노선을 기준으로 안내하고 undo로 원래 경로를 복원한다', async () => {
  await run(() => add(A))
  await run(() => add(B))
  const path: Coordinate[] = [A, [127.005, 37.501], B]
  // 기존 도로 참고 파일을 연 상태의 fixture를 준비한다.
  route().alignment!.paths = [path]
  route().geometry.coordinates = path
  const before = map.scenario
  const target: DragTarget = { kind: 'route', origin: [127.005, 37.5] }
  await run(() => { map.onDragStart(); map.onDrag(target, [127.015, 37.51]) })
  expect(route().alignment!.paths).toBeUndefined()
  await run(() => map.onDrag(target, [127.025, 37.52]))
  expect(container.querySelector('.status-toast')!.textContent).toBe('도로 따라가기 구간 1개를 해제했습니다. 다시 적용해 주세요.')
  await run(() => map.onDragEnd())
  await undo()
  expect(map.scenario).toBe(before)
  expect(route().alignment!.paths).toEqual([path])
})

it('역명과 감상 모드는 저장 데이터와 이력을 바꾸지 않고 편집 도구를 안전하게 복구한다', async () => {
  await run(() => add(A)); await run(() => add(B))
  const before = map.scenario
  const select = container.querySelector('select[aria-label="지도 역명 표시"]') as HTMLSelectElement
  await run(() => { select.value = 'hidden'; select.dispatchEvent(new Event('change', { bubbles: true })) })
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '감상용 보기')!.click())
  expect(map.scenario).toBe(before)
  expect(container.querySelector('.selected-card')).toBeNull()
  expect((container.querySelector('button[aria-keyshortcuts="2 X"]') as HTMLButtonElement).disabled).toBe(true)
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '편집으로 돌아가기')!.click())
  expect(map.scenario).toBe(before); expect(select.value).toBe('hidden'); expect(map.mode).toBe('select')
  await undo(); expect(route().stations).toHaveLength(1)
})
it('도로 찾기 중 감상 보기로 전환하면 요청을 취소하고 늦은 경로를 적용하지 않는다', async () => {
  await run(() => add(A)); await run(() => add(B)); await run(() => map.onSelect({ kind: 'segment', index: 0 }))
  await run(() => (container.querySelector('.road-button') as HTMLButtonElement).click())
  const request = roadRequest!
  expect(request.signal.aborted).toBe(false)
  const before = map.scenario
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '감상용 보기')!.click())
  expect(request.signal.aborted).toBe(true)
  await act(async () => { request.resolve([A, [127.005, 37.504], B]); await Promise.resolve() })
  expect(map.scenario).toBe(before)
})
it('제안 선형 추가는한undo이고활성선택은JSON저장순서와원제안을바꾸지않는다', async () => {
  const { appendProposal } = await import('./lib/proposalPlanning')
  const { saveScenario } = await import('./lib/storage')
  const original = map.scenario
  const reference = { schemaVersion: 1 as const, lineId: 'proposal', name: '제안', planSource: { name: '시험 계획', url: 'https://example.com/plan', date: null, verifiedAt: '2026-10-05' }, alignmentSource: { name: '시험 선형', url: 'https://example.com/alignment', date: null, quality: 'digitized' as const, crs: 'EPSG:4326' as const, accuracyMetres: null, fileSha256: 'a'.repeat(64), usageTerms: '시험 입력' }, geometry: { type: 'LineString' as const, coordinates: [A, B] } }
  const next = appendProposal(appendProposal(original, reference), { ...reference, name: '대안' })
  expect(container.textContent).not.toContain('노선 자동 생성')
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === '제안 노선 설계')!.click())
  await run(() => { expect(generator.apply(next, original)).toBe(true) })
  expect(map.scenario.routes).toHaveLength(3)
  const choose = () => { const e = container.querySelector<HTMLSelectElement>('[aria-label="편집할 가상노선"]')!; e.value = next.routes[2].id; e.dispatchEvent(new Event('change', { bubbles: true })) }
  await run(choose)
  expect(map.scenario.routes[0].id).toBe(next.routes[2].id)
  await undo(); expect(map.scenario).toBe(original)
  await run(() => (container.querySelector('button[title="다시 실행"]') as HTMLButtonElement).click())
  await run(choose)
  await run(() => (container.querySelector('button[title="저장"]') as HTMLButtonElement).click())
  const saved = vi.mocked(saveScenario).mock.calls.at(-1)![0]
  expect(saved.routes.map(r => r.id)).toEqual(next.routes.map(r => r.id))
  expect(saved.routes.map(r => r.proposalReference)).toEqual(next.routes.map(r => r.proposalReference))
})


it('연결된 상대 곡선의 범위 제한으로 기존 역 연결이 실패하면 원본과 오류를 보존한다', async () => {
  const make = (id: string, start: Coordinate, end: Coordinate) => {
    const base = appendAnchor(appendAnchor({ id, name: id, stations: [], geometry: { type: 'LineString' as const, coordinates: [] } }, start), end)
    return { ...base, stations: [{ id: `${id}-station`, name: '공유 역', coordinate: end, along: { segment: 0, t: 1 } }] }
  }
  const source = make('source', [126.98, 37.5], [126.99, 37.5])
  const peer = setSegmentShape(make('peer', [124.99, 37.5], [126.99, 37.5]), 0, 's')
  const joined = linkInterchange({ ...map.scenario, routes: [source, peer] }, source.id, source.stations[0].id, peer.id, peer.stations[0].id)
  await run(() => [...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '제안 노선 설계')!.click())
  await run(() => { generator.apply(joined, map.scenario) })
  await run(() => map.onSelectVirtualStation(source.id, source.stations[0].id))
  expect(map.selected).toEqual({ kind: 'station', index: 0 })
  const before = structuredClone(map.scenario)
  await run(() => map.onConnect('existing-a', '기준망 역'))
  expect(map.scenario).toEqual(before)
  expect(container.querySelector('.status-toast')!.textContent).toContain('구간이 너무 길거나')
  expect(container.querySelector('.status-toast')!.textContent).not.toContain('연결하고 역 이름을 맞췄습니다')
})


describe('정차역 삭제 이후 편집 상태 (#49)', () => {
  it.each([
    ['first', 'button'], ['first', 'keyboard'],
    ['end', 'button'], ['end', 'keyboard'],
    ['middle', 'button'], ['middle', 'keyboard'],
  ])('%s 역을 %s로 삭제하면 선형을 보존하고 추가 모드를 끝내며 저장·재열기에 반영한다', async (position, action) => {
    const { saveScenario, listScenarios } = await import('./lib/storage')
    await run(() => (container.querySelector('[aria-label="역 추가"]') as HTMLButtonElement).click())
    await run(() => add(A))
    if (position !== 'first') await run(() => add(B))
    if (position === 'middle') await run(() => add([127.005, 37.5]))
    const selectedId = route().stations[map.selected!.index].id
    const geometry = structuredClone(route().geometry), alignment = structuredClone(route().alignment)
    const before = structuredClone(map.scenario)
    if (action === 'button') await run(() => (container.querySelector('[aria-label="선택한 역 삭제"]') as HTMLButtonElement).click())
    else await run(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })))
    expect(route().stations.some(station => station.id === selectedId)).toBe(false)
    expect(route().stations).toHaveLength(before.routes[0].stations.length - 1)
    expect(route().geometry).toEqual(geometry)
    expect(route().alignment).toEqual(alignment)
    expect(map.selected).toBeNull()
    expect(map.mode).toBe('select')
    expect(container.querySelector('.status-toast')!.textContent).toBe('역을 삭제했습니다.')
    expect(container.querySelector('.selected-card')).toBeNull()
    expect(parseScenario(JSON.parse(JSON.stringify(map.scenario)))).toEqual(map.scenario)
    const deleted = structuredClone(map.scenario)
    vi.mocked(saveScenario).mockImplementationOnce(async item => {
      vi.mocked(listScenarios).mockResolvedValueOnce({ items: [structuredClone(item)], skipped: 0 })
    })
    await undo()
    expect(map.scenario).toEqual(before)
    await run(() => (container.querySelector('[aria-label="다시 실행"]') as HTMLButtonElement).click())
    expect(map.scenario).toEqual(deleted)
    await run(() => (container.querySelector('button[title="저장"]') as HTMLButtonElement).click())
    const saved = vi.mocked(saveScenario).mock.calls.at(-1)![0]
    expect(saved.routes[0].stations.some(station => station.id === selectedId)).toBe(false)
    await run(() => (container.querySelector('button[title="파일"]') as HTMLButtonElement).click())
    await run(() => (document.querySelector('[role="menuitem"][title="작업 열기"]') as HTMLButtonElement).click())
    await run(() => container.querySelector<HTMLButtonElement>('.saved-row button')!.click())
    expect(map.scenario).toEqual(saved)
    expect(route().stations.some(station => station.id === selectedId)).toBe(false)
    expect(route().geometry).toEqual(geometry)
  })
})

describe('editor status and file menu (#85)', () => {
  const statusText = () => container.querySelector('.save-status')?.textContent ?? ''
  it('shows nothing for an untouched new scenario, unsaved changes after an edit, and saved time only after a real save', async () => {
    expect(container.querySelector('.save-status')).toBeNull()
    await run(() => map.onAddVertex(A))
    expect(statusText()).toBe('저장 안 된 변경')
    await run(() => (container.querySelector('button[title="저장"]') as HTMLButtonElement).click())
    expect(statusText()).toMatch(/^저장됨 · \d{1,2}:\d{2}$/)
    await run(() => map.onAddVertex(B))
    expect(statusText()).toBe('저장 안 된 변경')
    await undo()
    expect(statusText()).toMatch(/^저장됨 · /)
  })

  it('keeps the unsaved state when saving fails', async () => {
    const { saveScenario } = await import('./lib/storage')
    await run(() => map.onAddVertex(A))
    vi.mocked(saveScenario).mockRejectedValueOnce(Error('브라우저 저장 공간이 부족합니다.'))
    await run(() => (container.querySelector('button[title="저장"]') as HTMLButtonElement).click())
    expect(statusText()).toBe('저장 안 된 변경')
  })

  it('groups open, import and exports under one keyboard-operable file menu while save stays separate', async () => {
    const trigger = container.querySelector('button[title="파일"]') as HTMLButtonElement
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    expect(container.querySelector('button[title="저장"]')).not.toBeNull()
    expect(document.querySelector('[role="menu"]')).toBeNull()
    await run(() => trigger.click())
    const items = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
    expect(items.map(item => item.textContent)).toEqual(['작업 열기', '가져오기', 'JSON 내보내기', '이미지로 내보내기'])
    expect(document.activeElement).toBe(items[0])
    const menu = document.querySelector('[role="menu"]') as HTMLElement
    await run(() => menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })))
    expect(document.activeElement).toBe(items[3])
    await run(() => menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await run(() => trigger.click())
    await run(() => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(document.querySelector('[role="menu"]')).toBeNull()
    await run(() => trigger.click())
    await run(() => (document.querySelector('[role="menuitem"][title="작업 열기"]') as HTMLButtonElement).click())
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.body.textContent).toContain('저장된 작업')
  })

  it('opens the menu with ArrowDown on the trigger and returns focus on Tab or after choosing an item (review #85)', async () => {
    const trigger = container.querySelector('button[title="파일"]') as HTMLButtonElement
    trigger.focus()
    await run(() => trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true })))
    expect(document.querySelector('[role="menu"]')).not.toBeNull()
    expect(trigger.getAttribute('aria-controls')).toBe('file-menu-list')
    await run(() => document.querySelector('[role="menu"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })))
    expect(document.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-controls')).toBeNull()
    await run(() => trigger.click())
    await run(() => (document.querySelector('[role="menuitem"][title="가져오기"]') as HTMLButtonElement).click())
    expect(document.activeElement).toBe(trigger)
    await run(() => trigger.click())
    await run(() => window.dispatchEvent(new Event('resize')))
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })

  it('does not move the map under a station that starts being dragged, but reveals a hidden one that was only selected (review #85)', async () => {
    await run(() => map.onAddVertex(A))
    await run(() => map.onAddVertex(B))
    await run(() => (container.querySelector('[aria-label="역 추가"]') as HTMLButtonElement).click())
    await run(() => map.onAddStation(A, () => false))
    const flyTo = vi.fn()
    const box = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 1440, bottom: 1000, width: 1440, height: 1000 }), clientWidth: 1440, clientHeight: 1000 }
    map.mapRef.current = { flyTo, getZoom: () => 15, getContainer: () => box, project: () => ({ x: 100, y: 400 }) } as unknown as MapInstance
    document.querySelectorAll<HTMLElement>('.panel').forEach((panel, index) => { panel.getBoundingClientRect = () => ({ left: index ? 1076 : 16, right: index ? 1424 : 328, top: 80, bottom: 984, width: index ? 348 : 312, height: 904 }) as DOMRect })
    const index = route().stations.length - 1
    await run(() => { map.onSelect({ kind: 'station', index }); map.onDragStart() })
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
    expect(flyTo).not.toHaveBeenCalled()
    await run(() => map.onDragEnd())
    await run(() => map.onSelect({ kind: 'station', index }))
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)) })
    expect(flyTo).toHaveBeenCalledTimes(1)
  })

  it('shows station, alignment-point and route limits next to the stop list', async () => {
    await run(() => map.onAddVertex(A))
    await run(() => map.onAddVertex(B))
    const meter = container.querySelector('.limit-meter')!
    expect(meter.textContent).toContain('역 ')
    expect(meter.textContent).toContain(`선형 점 2/${MAX_ALIGNMENT_POINTS}`)
    expect(meter.textContent).toContain('노선 1/50')
  })

  it('has no map-centre station button and moves list selections clear of the panels', async () => {
    await run(() => map.onAddVertex(A))
    await run(() => map.onAddVertex(B))
    const flyTo = vi.fn(), panelLeft = { left: 16, top: 80, right: 328, bottom: 984, width: 312, height: 904 }
    const container2 = { getBoundingClientRect: () => ({ left: 0, top: 0, right: 1440, bottom: 1000, width: 1440, height: 1000 }), clientWidth: 1440, clientHeight: 1000 }
    map.mapRef.current = { flyTo, getZoom: () => 15, getContainer: () => container2, getCenter: () => ({ lng: 127.005, lat: 37.5 }), project: (point: Coordinate | { lng: number; lat: number }) => { const [x, y] = Array.isArray(point) ? point : [point.lng, point.lat]; return { x: (x - 127) * 100000, y: (y - 37.5) * 100000 } } } as unknown as MapInstance
    const panels = [...document.querySelectorAll<HTMLElement>('.panel')]
    panels.forEach((panel, index) => { panel.getBoundingClientRect = () => (index === 0 ? panelLeft : { ...panelLeft, left: 1076, right: 1424, width: 348 }) as DOMRect })
    await run(() => (container.querySelector('[aria-label="역 추가"]') as HTMLButtonElement).click())
    // #101: 지도 중앙 역 추가와 역 추가 안내는 두지 않는다(지도 클릭으로 추가).
    expect(container.querySelector('.center-add')).toBeNull()
    expect(container.querySelector('.editor-hint')).toBeNull()
    await run(() => add([127.005, 37.5]))
    const first = [...container.querySelectorAll<HTMLButtonElement>('.station-list button')][0]
    await run(() => first.click())
    expect(flyTo).toHaveBeenCalledWith(expect.objectContaining({ zoom: 15, offset: [(344 - 380) / 2, 0] }))
  })
})
