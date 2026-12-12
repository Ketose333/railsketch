import { coverageContainsSegment } from './lib/coverageScope'
import { parseRouteCostStudy, type RouteCostStudy } from './lib/proposalCosts'
import { activeRouteView, persistedRouteOrder } from './lib/activeRoute'
import ProposalDialog from './components/ProposalDialog'
import MobilePanelTabs, { visibleMobilePanel, type MobilePanel } from './components/MobilePanelTabs'
import { suggestDemandStations } from './lib/demandStationProposal'
import { parseStationProposalRuns } from './lib/proposalPlanning'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { parseOperationsStudy, type OperationsStudy } from './lib/operationsAnalysis'
import { ChartNoAxesCombined, Moon, Plus, Route, Save, Sun } from 'lucide-react'
import type { Map as MapInstance } from 'maplibre-gl'
import { appendAnchor, prependAnchor, insertAnchor, routeSegments, setSegmentShape, connectStationToCoordinate, hasRoadPath, isCoordinate, moveAnchor, moveCurveHandle, removeAnchor, selectedSegmentIndex, setSegmentCurved, translateRoute } from './lib/alignment'
import { attachStation, moveStation, placeStation, remapStationSelection, stationIndexById, type NearTest, type StationPlacement } from './lib/stationEditing'
import { isOccluded, overlayPadding, saveStatus, scenarioKey, type Padding, type SaveBase } from './lib/editorStatus'
import FileMenu from './components/FileMenu'
import { linkInterchange, unlinkInterchange, moveInterchangeStation, reconcileInterchanges } from './lib/interchanges'
import { pointAtRatio } from './lib/stationAlong'
import { pushHistory, previewDrag, redoHistory, undoHistory, type History } from './lib/history'
import { blankScenario, cloneScenario, scenarioHasBranches, createEmptyRoute, MAX_ROUTE_BRANCHES, MAX_SCENARIO_ROUTES, parseScenario, routeColor } from './lib/scenario'
import { applyRoadCurves, isMinCurveRadius, roadCurveMessage, routeMinCurveRadius } from './lib/roadCurve'
import { convertScenarioRoadPaths, roadPathConversionMessage } from './lib/legacyRoadPaths'
import { addBranch, branchLabel, branchSubtree, persistSection, removeBranch, renameBranch, sectionBranchId, sectionView, settleBranches } from './lib/routeSections'
import { loadBaseline, type Baseline } from './lib/baseline'
import { stationDisplayCoordinate } from './lib/mapFeatures'
import { getWarnings } from './lib/warnings'
import { emphasizedLineId, lineBounds, stationBounds } from './lib/lineList'
import { existingStationPickAction } from './lib/stationSearch'
import { hasTileFailure, ObstacleTileStore, type Segment } from './lib/obstacleTiles'
import { listScenarios, saveScenario, type ScenarioList } from './lib/storage'
import { STATUS } from './config'
import { loadTheme, saveTheme, type Theme } from './lib/theme'
import { useRouteColorSession } from './lib/useRouteColorSession'
import { findRoadPath, RoadTileStore } from './lib/roads'
import { ROAD_CANCEL_MESSAGE, useRoadFollow } from './lib/useRoadFollow'
import BrandHeader from './components/BrandHeader'
import { opensExpressExampleOnStart, opensSavedOnStart } from './lib/site'
import { createExpressExample } from './lib/expressExample'
import { useEditorKeys } from './lib/useEditorKeys'
import { type StationNameMode } from './lib/editorView'
import MapViewControls from './components/MapViewControls'
import EditorToolbar, { type Mode } from './components/EditorToolbar'
import LayerPanel from './components/LayerPanel'
import InspectorPanel, { type DragTarget, type Selected } from './components/InspectorPanel'
import MapCanvas from './components/MapCanvas'
import SoloChip from './components/SoloChip'
import ExportImageDialog, { type ExportImageOptions } from './components/ExportImageDialog'
import Modal from './components/Modal'
import { exportBlockReason, exportScopeBlockReason, type Size } from './lib/routeImage'
import { downloadBlob, EXPORT_DEADLINE_MS, exportRouteImage, isCancelled, withDeadline, type ExportResult } from './lib/routeImageExport'
import type { Coordinate, NetworkStatus, Scenario, ScenarioRoute, Warning } from './types'

const INITIAL_VISIBILITY = Object.fromEntries(STATUS.map(item => [item.key, true])) as Record<NetworkStatus, boolean>
const OperationsDialog = lazy(() => import('./components/OperationsDialog'))
const EMPTY_BASELINE: Baseline = { coverage: null, lines: [], stations: [], tracks: [], error: null }
function updateRoute(scenario: Scenario, fn: (draft: Scenario) => void): Scenario {
  const next = cloneScenario(scenario)
  fn(next)
  next.updatedAt = new Date().toISOString()
  return next
}

function downloadScenario(scenario: Scenario) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(scenario, null, 2)], { type: 'application/json' }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `rail-scenario-${scenario.id.slice(0, 8)}.json`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function App() {
  const [baseline, setBaseline] = useState<Baseline>(EMPTY_BASELINE)
  const [storedHistory, setStoredHistory] = useState<History>(() => ({ past: [], current: typeof location !== 'undefined' && opensExpressExampleOnStart(location.search) ? createExpressExample('example-express-v1') : blankScenario('unavailable'), future: [] }))
  const [activeRouteId, setActiveRouteId] = useState<string | null>(null)
  // 저장 상태 표시(#85): 마지막으로 저장하거나 연 시나리오. 편집하면 updatedAt 이 바뀌어 '저장 안 된 변경'이 된다.
  const [saveBase, setSaveBase] = useState<SaveBase>(() => ({ key: scenarioKey(storedHistory.current), savedAt: null, source: 'new' }))
  const activeIdRef = useRef(activeRouteId); activeIdRef.current = activeRouteId
  // 편집 중인 분기(#99 2단계). null 이면 본선. 편집 함수는 routes[0]만 고치므로 분기를 routes[0] 자리에 둔 구간 뷰로 편집한다.
  const [activeBranchId, setActiveBranchId] = useState<string | null>(null)
  const activeBranchRef = useRef(activeBranchId); activeBranchRef.current = activeBranchId
  // 노선 순서만 바꾼 뷰(저장 형태 그대로). 내보내기·분석·검토는 이것을 쓴다.
  const routeScenario = useMemo(() => activeRouteView(storedHistory.current, activeRouteId), [storedHistory, activeRouteId])
  // 편집이 만든 뷰를 저장 형태에 묶어 두어, 다음 화면에서도 같은 객체가 history.current 가 되게 한다
  // (색상 선택처럼 객체 동일성으로 연속 입력을 한 undo 단계로 묶는 기능이 분기·다른 노선에서도 동작하도록).
  const rememberedViews = useRef(new WeakMap<Scenario, { key: string; view: Scenario }>())
  const history = useMemo(() => {
    const remembered = rememberedViews.current.get(storedHistory.current)
    const current = remembered?.key === `${activeRouteId}|${activeBranchId}` ? remembered.view : sectionView(routeScenario, activeBranchId)
    return { ...storedHistory, current }
  }, [storedHistory, routeScenario, activeRouteId, activeBranchId])
  const setHistory = useCallback((action: History | ((history: History) => History)) => {
    setStoredHistory(prev => {
      const view = { ...prev, current: sectionView(activeRouteView(prev.current, activeIdRef.current), activeBranchRef.current) }
      const next = typeof action === 'function' ? action(view) : action
      const persist = (s: Scenario) => persistedRouteOrder(persistSection(s), prev.current)
      const current = persist(next.current)
      // 지금 고른 노선·구간의 뷰 모양일 때만 기억한다(undo 로 꺼낸 저장 형태 등은 다시 계산).
      if (next.current !== current && next.current.routes[0]?.id === activeRouteView(current, activeIdRef.current).routes[0]?.id && sectionBranchId(next.current) === activeBranchRef.current) rememberedViews.current.set(current, { key: `${activeIdRef.current}|${activeBranchRef.current}`, view: next.current })
      return { ...next, current, past: next.past.map(persist), future: next.future.map(persist) }
    })
  }, [])
  const [analysisScenario, setAnalysisScenario] = useState<Scenario>(() => routeScenario)
  const dragOriginal = useRef<Scenario | null>(null)
  const dragRecorded = useRef(false)
  // 선 위 역을 끌면 정렬로 배열 위치가 바뀔 수 있어, 드래그 중인 역은 ID 로 따라간다(#68).
  const dragStationId = useRef<string | null>(null)
  const historyRef = useRef(history)
  historyRef.current = history
  const [saved, setSaved] = useState<Scenario[]>([])
  const [stationNameMode, setStationNameMode] = useState<StationNameMode>('all')
  const [viewing, setViewing] = useState(false)
  const [mode, setMode] = useState<Mode>('select')
  const [selected, setSelected] = useState<Selected>(null)
  const [selectedExistingStationId, setSelectedExistingStationId] = useState<string | null>(null)
  const visible = INITIAL_VISIBILITY
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null)
  // '이 노선만 보기'(#65): 화면 상태일 뿐 시나리오(저장·JSON)에는 들어가지 않는다.
  const [soloLineId, setSoloLineId] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [showGenerate, setShowGenerate] = useState(false)
  const [showOperations, setShowOperations] = useState(() => typeof location !== 'undefined' && opensExpressExampleOnStart(location.search))
  const [showSaved, setShowSaved] = useState(() => typeof location !== 'undefined' && opensSavedOnStart(location.search))
  const [busy, setBusy] = useState(false)
  const [imageExport, setImageExport] = useState<{ viewport: Size; busy: boolean; error: string | null } | null>(null)
  const exportAbort = useRef<AbortController | null>(null)
  const [theme, setTheme] = useState<Theme>(() => loadTheme())
  const [leftCollapsed, setLeftCollapsed] = useState(false)
  const [rightCollapsed, setRightCollapsed] = useState(false)
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>('map')
  const [tileStore] = useState(() => new ObstacleTileStore())
  // 도로 참고 자료는 '도로 따라가기'를 누를 때만 읽는다(초기 필수 로딩과 분리).
  const [roadStore] = useState(() => new RoadTileStore())
  const obstacles = useSyncExternalStore(tileStore.subscribe, tileStore.getSnapshot)
  const fileRef = useRef<HTMLInputElement>(null)
  const mapRef = useRef<MapInstance | null>(null)

  const routeColorSession = useRouteColorSession(historyRef, setHistory, setMessage)
  const resetColorSession = routeColorSession.reset
  const commit = useCallback((fn: (scenario: Scenario) => Scenario) => {
    resetColorSession()
    setHistory(prev => pushHistory(prev, fn(prev.current)))
  }, [resetColorSession])
  const replace = useCallback((scenario: Scenario, keepSection = false) => { resetColorSession(); if (!keepSection) { activeBranchRef.current = null; setActiveBranchId(null) } setHistory({ past: [], current: scenario, future: [] }); setSelected(null) }, [resetColorSession])
  const applyOperations = useCallback((study: OperationsStudy) => {
    const parsed = parseOperationsStudy(study)
    // 모달이 적용 성공을 표시하기 전에 파일 상한과 기존 저장 계약도 확인한다.
    parseScenario({ ...historyRef.current.current, operationalStudy: parsed })
    commit(current => updateRoute(current, draft => { draft.operationalStudy = parsed }))
    setMessage('운행 가정과 대안 비교를 적용했습니다.')
  }, [commit])
  const undo = () => { resetColorSession(); setSelected(null); setHistory(undoHistory) }
  const redo = () => { resetColorSession(); setSelected(null); setHistory(redoHistory) }

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 4500)
    return () => window.clearTimeout(timer)
  }, [message])

  useEffect(() => { document.documentElement.dataset.theme = theme; saveTheme(theme) }, [theme])
  // 대문의 시작 동작은 한 번만 적용한다. 저장 작업과 예제가 함께 요청되면 저장 목록이 우선이다.
  useEffect(() => {
    const url = new URL(location.href)
    const saved = opensSavedOnStart(url.search), example = url.searchParams.get('example') === 'express'
    if (!saved && !example) return
    if (saved) url.searchParams.delete('open')
    if (example) url.searchParams.delete('example')
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`)
  }, [])
  useEffect(() => { loadBaseline().then(data => {
    setBaseline(data)
    if (data.error) setMessage(`일부 기준망 자료 오류: ${data.error}`)
    if (data.coverage) setHistory(prev => {
      const stamp = (item: Scenario) => item.dataVersion === 'unavailable' ? { ...item, dataVersion: data.coverage!.asOf } : item
      return { past: prev.past.map(stamp), current: stamp(prev.current), future: prev.future.map(stamp) }
    })
  }) }, [])
  useEffect(() => { tileStore.start() }, [tileStore])
  const applySaved = ({ items, skipped }: ScenarioList) => { setSaved(items); if (skipped) setMessage(`손상된 시나리오 ${skipped}개를 건너뛰었습니다.`) }
  const refreshSaved = async () => applySaved(await listScenarios())
  useEffect(() => { listScenarios().then(applySaved).catch(error => setMessage(error.message)) }, [])
  useEffect(() => { const timer = setTimeout(() => setAnalysisScenario(routeScenario), 120); return () => clearTimeout(timer) }, [routeScenario])

  const scenario = history.current
  // 실행 취소 등으로 고른 분기가 사라지면 본선으로 돌아간다.
  const editingBranchId = sectionBranchId(scenario)
  useEffect(() => { if (activeBranchId !== null && editingBranchId === null) { activeBranchRef.current = null; setActiveBranchId(null); setSelected(null) } }, [activeBranchId, editingBranchId])
  const trunkRoute = routeScenario.routes[0]
  // '여기서 분기 추가'를 누른 뒤 첫 클릭을 기다리는 분기역 ID. 그리기 도구를 벗어나면 취소된다.
  const [pendingBranchFrom, setPendingBranchFrom] = useState<string | null>(null)
  useEffect(() => { if (mode !== 'draw') setPendingBranchFrom(null) }, [mode])
  const [confirmBranchDelete, setConfirmBranchDelete] = useState<string | null>(null)
  // 실행 취소 등으로 지울 분기가 사라지면 확인 대화도 닫는다(같은 ID 가 되살아나도 다시 열리지 않게).
  useEffect(() => { if (confirmBranchDelete && !trunkRoute.branches?.some(branch => branch.id === confirmBranchDelete)) setConfirmBranchDelete(null) }, [confirmBranchDelete, trunkRoute])
  // 분기 시작 대기 중 Esc 는 대기를 취소한다.
  useEffect(() => {
    if (!pendingBranchFrom) return
    const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') { setPendingBranchFrom(null); setMode('select'); setMessage('분기 추가를 취소했습니다.') } }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [pendingBranchFrom])
  // 끄는 동안 같은 거부 안내를 반복해 알리지 않는다(#108 리뷰 P3).
  const dragError = useRef<string | null>(null)
  const status = saveStatus(storedHistory.current, saveBase)
  // 지도 위에 떠 있는 좌우 패널 폭(#85). 지도 컨테이너를 알 수 없으면 null(기존처럼 가운데로 이동).
  const panelPadding = (): Padding | null => {
    const container = mapRef.current?.getContainer?.()
    if (!container) return null
    return overlayPadding(container.getBoundingClientRect(), [...document.querySelectorAll('.panel')].map(panel => panel.getBoundingClientRect()))
  }
  /** 패널에 가리지 않는 영역 가운데로 옮긴다. padding 은 카메라에 남으므로 쓰지 않고 offset 으로 한 번만 비킨다. */
  const reveal = (center: Coordinate, zoom: number) => {
    const padding = panelPadding()
    const offset = padding && (padding.left || padding.right || padding.top || padding.bottom) ? { offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2] as [number, number] } : {}
    mapRef.current?.flyTo({ center, zoom, ...offset })
  }
  /** 지도에서 고른 역이 패널 아래에 실제로 가려져 있으면 보이는 곳으로 옮긴다(가장자리 여유 없이 판정). */
  const revealIfHidden = (coordinate: Coordinate | undefined) => {
    const map = mapRef.current, container = map?.getContainer?.()
    if (!map || !container || !coordinate) return
    const padding = overlayPadding(container.getBoundingClientRect(), [...document.querySelectorAll('.panel')].map(panel => panel.getBoundingClientRect()), 0)
    if (isOccluded(map.project(coordinate), { width: container.clientWidth, height: container.clientHeight }, padding)) reveal(coordinate, map.getZoom())
  }
  // 역을 누르면 선택과 함께 드래그가 시작될 수 있어, 잠시 뒤 그사이 드래그가 없었을 때만 옮긴다(포인터 밑에서 지도가 움직이지 않게).
  const dragCount = useRef(0)
  const revealSelectedStation = (stationId: string | undefined) => {
    const started = dragCount.current
    window.setTimeout(() => {
      if (dragCount.current !== started || dragOriginal.current || !stationId) return
      revealIfHidden(historyRef.current.current.routes[0]?.stations.find(station => station.id === stationId)?.coordinate)
    }, 350)
  }
  const route = scenario.routes[0]
  // 단독 보기 중에는 단독 노선만 강조 대상이 된다(다른 노선 강조가 남은 단독 노선을 흐리게 하지 않도록, #65).
  const visibleSelectedLineId = useMemo(() => emphasizedLineId(baseline.lines, selectedLineId, visible, soloLineId), [baseline.lines, selectedLineId, visible, soloLineId])
  const bbox = baseline.coverage
  // 편집 중인 노선(디바운스 뒤)이 지나는 장애물 타일만 지연 로드한다.
  const tileSegments = useMemo(() => {
    const pointLists = analysisScenario.routes.map(r => r.geometry.coordinates)
    const segments: Segment[] = []
    for (const points of pointLists) for (let i = 1; i < points.length; i++) if (bbox && coverageContainsSegment(points[i - 1], points[i], bbox)) segments.push([points[i - 1], points[i]])
    return segments
  }, [analysisScenario, bbox])
  useEffect(() => { tileStore.request(tileSegments) }, [tileSegments, tileStore])
  const warnings = useMemo(() => getWarnings(analysisScenario, baseline.tracks, obstacles, baseline.coverage !== null, bbox), [analysisScenario, baseline, obstacles, bbox])
  const fitLine = (id: string) => {
    const line = baseline.lines.find(item => item.id === id)
    const box = line && (lineBounds(line, baseline.tracks) ?? stationBounds(baseline.stations, id))
    if (!box) return
    const wide = window.innerWidth > 1100
    const padding = wide ? { top: 150, bottom: 90, left: leftCollapsed ? 60 : 360, right: rightCollapsed ? 60 : 400 } : 40
    mapRef.current?.fitBounds([[box[0], box[1]], [box[2], box[3]]], { padding, maxZoom: 15, duration: 500 })
  }
  const selectLine = (id: string | null) => {
    setSelectedLineId(id)
    if (id) fitLine(id)
  }
  const setSoloLine = (id: string | null) => {
    setSoloLineId(id)
    if (id && selectedLineId && selectedLineId !== id) setSelectedLineId(null)
    if (id) fitLine(id)
  }
  const soloLine = soloLineId ? baseline.lines.find(item => item.id === soloLineId) ?? null : null
  const connectExistingStation = (id: string) => {
    if (selected?.kind !== 'station') { setMessage('먼저 가상 역을 선택해 주세요.'); return false }
    const existing = baseline.stations.find(station => station.id === id)
    if (!existing) { setMessage('기존 역 자료를 찾을 수 없습니다.'); return false }
    const station = route.stations[selected.index]
    if (!station) { setMessage('가상 역을 다시 선택해 주세요.'); return false }
    let connectedRoute: ScenarioRoute
    try {
      connectedRoute = existing.coordinate
        ? connectStationToCoordinate(route, selected.index, id, existing.name, existing.coordinate)
        : { ...route, stations: route.stations.map(item => item.id === station.id ? { ...item, connectsToStationId: id, name: existing.name } : item) }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '기존 역 연결에 실패했습니다.')
      return false
    }
    const connectedIndex = stationIndexById(connectedRoute, station.id)
    if (!editRoute(() => connectedRoute)) return false
    if (connectedIndex >= 0) setSelected({ kind: 'station', index: connectedIndex })
    setMessage(`기존 역 ${existing.name}에 연결하고 역 이름을 맞췄습니다.`)
    setMode('select')
    return true
  }
  const addRoute = () => {
    if (scenario.routes.length >= MAX_SCENARIO_ROUTES) { setMessage('시나리오에는 노선을 최대 50개까지 추가할 수 있습니다.'); return }
    const added = createEmptyRoute(scenario.routes)
    commit(s => updateRoute(s, draft => { draft.routes.push(added) }))
    activeBranchRef.current = null; setActiveBranchId(null)
    setActiveRouteId(added.id)
    setSelected(null)
    setSelectedExistingStationId(null)
    setMode('draw')
    setMessage(`${added.name}을 추가했습니다. 지도에서 선형을 그리세요.`)
  }
  const deleteRoute = () => {
    if (scenario.routes.length <= 1) { setMessage('시나리오에는 노선이 하나 이상 필요합니다.'); return }
    const removedName = route.name
    const nextRoute = scenario.routes.find(item => item.id !== route.id)!
    activeBranchRef.current = null; setActiveBranchId(null)
    commit(s => reconcileInterchanges(s, updateRoute(s, draft => { draft.routes = draft.routes.filter(item => item.id !== route.id) }), route.id))
    setActiveRouteId(nextRoute.id)
    setSelected(null)
    setSelectedExistingStationId(null)
    setMode('select')
    setMessage(`${removedName}을 삭제했습니다. 실행 취소로 되돌릴 수 있습니다.`)
  }
  const selectRoute = (id: string) => {
    if (id === route.id) return
    resetColorSession()
    setSelected(null)
    setSelectedExistingStationId(null)
    setMode('select')
    activeBranchRef.current = null; setActiveBranchId(null)
    setActiveRouteId(id)
  }
  /** 구간 선택 탭(#99): 본선(null) 또는 분기 ID. */
  const selectSection = (branchId: string | null) => {
    if (branchId === editingBranchId) return
    resetColorSession()
    setSelected(null)
    setSelectedExistingStationId(null)
    setMode('select')
    activeBranchRef.current = branchId; setActiveBranchId(branchId)
  }
  const selectExistingStation = (id: string | null) => {
    setSelectedExistingStationId(id)
    if (!id) return
    const station = baseline.stations.find(item => item.id === id)
    const action = existingStationPickAction(mode, selected?.kind ?? null)
    if (action === 'connect') connectExistingStation(id)
    else {
      if (action === 'select-virtual-first') setMessage('먼저 가상 역을 선택해 주세요.')
      setSelected(null)
    }
    setRightCollapsed(false)
    const displayCoordinate = station ? stationDisplayCoordinate(baseline, station.id, soloLineId) : null
    if (displayCoordinate && mapRef.current) reveal(displayCoordinate, Math.max(mapRef.current.getZoom(), 13))
  }

  const handleSave = async () => {
    try {
      setBusy(true)
      const next = updateRoute(storedHistory.current, () => {})
      await saveScenario(next)
      // 저장은 편집 중인 구간(분기)을 그대로 둔다.
      replace(next, true)
      setSaveBase({ key: scenarioKey(next), savedAt: new Date().toISOString(), source: 'saved' })
      await refreshSaved()
      setMessage('이 브라우저에 저장했습니다. 별도 백업은 JSON 내보내기를 이용하세요.')
    } catch (error) { setMessage(error instanceof Error ? error.message : '저장하지 못했습니다.') }
    finally { setBusy(false) }
  }
  const handleImport = async (file: File) => {
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('파일이 너무 큽니다. 4MB 이하만 가져올 수 있습니다.')
      const imported = parseScenario(JSON.parse(await file.text()))
      // 기존 도로 참고 꺾은선은 열 때 곡선으로 바꾼다(#114).
      const converted = convertScenarioRoadPaths(imported)
      replace(converted.scenario)
      setSaveBase({ key: scenarioKey(imported), savedAt: null, source: 'imported' })
      setMessage(`파일을 가져왔습니다. ${roadPathConversionMessage(converted) || '브라우저에 보관하려면 저장을 누르세요.'}`)
    } catch (error) { setMessage(error instanceof Error ? error.message : '파일을 읽지 못했습니다.') }
    if (fileRef.current) fileRef.current.value = ''
  }
  const openImageExport = () => {
    const canvas = mapRef.current?.getContainer()
    setImageExport({ viewport: { width: canvas?.clientWidth || window.innerWidth, height: canvas?.clientHeight || window.innerHeight }, busy: false, error: null })
  }
  const prepareImagePreview = useCallback(async (options: ExportImageOptions, signal: AbortSignal) => {
    const controller = new AbortController()
    const cancel = () => controller.abort(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
    try {
      return await withDeadline(inner => exportRouteImage({ scenario: routeScenario, baseline, visible, soloLineId: soloLine?.id ?? null, theme, stationNameMode, selectedStationIndex: selected?.kind === 'station' && !editingBranchId ? selected.index : null, viewport: imageExport?.viewport ?? { width: 1200, height: 675 }, ...options }, inner), EXPORT_DEADLINE_MS, controller)
    } finally { signal.removeEventListener('abort', cancel) }
  }, [routeScenario, editingBranchId, baseline, visible, soloLine?.id, theme, stationNameMode, selected, imageExport?.viewport])
  const handleImageExport = async (options: ExportImageOptions, prepared?: ExportResult) => {
    if (!imageExport || imageExport.busy) return
    exportAbort.current?.abort()
    const controller = new AbortController()
    exportAbort.current = controller
    setImageExport(prev => prev && { ...prev, busy: true, error: null })
    try {
      const result = prepared ?? await withDeadline(signal => exportRouteImage({ scenario: routeScenario, baseline, visible, soloLineId: soloLine?.id ?? null, theme, stationNameMode, selectedStationIndex: selected?.kind === 'station' && !editingBranchId ? selected.index : null, viewport: imageExport.viewport, ...options }, signal), EXPORT_DEADLINE_MS, controller)
      if (controller.signal.aborted || exportAbort.current !== controller) return
      downloadBlob(result.blob, result.filename)
      setImageExport(null)
      setMessage(`이미지를 저장했습니다: ${result.filename}`)
    } catch (error) {
      // 사용자가 취소해 대화상자를 닫았으면 늦게 온 결과·오류는 버린다.
      if (exportAbort.current !== controller || isCancelled(error)) return
      setImageExport(prev => prev && { ...prev, busy: false, error: error instanceof Error ? error.message : '이미지를 만들지 못했습니다.' })
    } finally {
      if (exportAbort.current === controller) exportAbort.current = null
    }
  }
  const closeImageExport = () => {
    exportAbort.current?.abort(new DOMException('사용자 취소', 'AbortError'))
    exportAbort.current = null
    setImageExport(null)
  }
  /** branchAfter 를 주면 편집 뒤 그 구간(null=본선)을 편집 대상으로 삼는다(분기 추가·삭제). */
  const editScenario = (edit: (scenario: Scenario) => Scenario, dragging = false, branchAfter?: string | null) => {
    resetColorSession()
    try {
      const previousRoute = historyRef.current.current.routes[0]
      const before = historyRef.current.current
      // 구간 뷰를 저장 형태로 되돌려 환승·분기 트리를 맞춘다(뷰에서는 본선 역이 표식 분기 안에 숨어 있다).
      const beforeStored = persistSection(before)
      const edited = persistSection({ ...edit(before), updatedAt: new Date().toISOString() })
      // 분기역이 움직이면 분기 시작점이 따라오고, 분기역을 지우거나 분기 시작점을 떼는 편집은 거부한다(#99 2단계).
      const settled = settleBranches(beforeStored, reconcileInterchanges(beforeStored, edited, previousRoute.id))
      const branchId = branchAfter === undefined ? activeBranchRef.current : branchAfter
      const next = sectionView(settled, branchId)
      if (branchAfter !== undefined) { activeBranchRef.current = branchAfter; setActiveBranchId(branchAfter) }
      // 편집 뒤 역 배열이 (구간, t) 순으로 다시 정렬되므로 선택한 역은 ID 로 다시 맞춘다.
      setSelected(selection => remapStationSelection(selection, previousRoute, next.routes[0]))
      if (dragging) {
        const original = dragOriginal.current ?? historyRef.current.current
        const first = !dragRecorded.current
        const advance = (prev: History) => previewDrag(prev, next, original, first)
        historyRef.current = advance(historyRef.current)
        setHistory(advance)
        dragRecorded.current = true
      } else {
        historyRef.current = pushHistory(historyRef.current, next)
        setHistory(prev => pushHistory(prev, next))
      }
      return true
    } catch (error) {
      const text = error instanceof Error ? error.message : '편집하지 못했습니다.'
      if (dragging && dragError.current === text) return false
      if (dragging) dragError.current = text
      setMessage(text)
      return false
    }
  }
  const editStoredRoute = (edit: (route: ScenarioRoute) => ScenarioRoute, branchAfter?: string | null) => editScenario(current => {
    const stored = persistSection(current)
    return { ...stored, routes: [edit(stored.routes[0]), ...stored.routes.slice(1)] }
  }, false, branchAfter)
  const startBranch = () => {
    if (selected?.kind !== 'station') return
    const station = route.stations[selected.index]
    if (!station?.along) { setMessage('분기는 선 위 정차역에서만 시작할 수 있습니다.'); return }
    if ((trunkRoute.branches?.length ?? 0) >= MAX_ROUTE_BRANCHES) { setMessage(`노선 분기는 ${MAX_ROUTE_BRANCHES}개까지 둘 수 있습니다.`); return }
    setMode('draw')
    setPendingBranchFrom(station.id)
    setMessage(`${station.name}에서 갈라질 방향으로 지도를 클릭하세요. Esc로 취소합니다.`)
  }
  const createBranch = (point: Coordinate) => {
    const from = pendingBranchFrom
    if (!from) return
    if (!isCoordinate(point)) { setMessage('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.'); return }
    const id = crypto.randomUUID()
    let label = ''
    if (!editStoredRoute(current => { const added = addBranch(current, from, point, id); label = branchLabel(current, added.branch); return added.route }, id)) return
    setPendingBranchFrom(null)
    setSelected({ kind: 'vertex', index: 1 })
    setMessage(`${label}를 만들었습니다. 지도를 계속 클릭하면 분기를 이어 그립니다.`)
  }
  const changeBranchName = (name: string) => {
    const branchId = editingBranchId
    if (branchId) editStoredRoute(current => renameBranch(current, branchId, name), branchId)
  }
  const deleteBranch = (branchId: string) => {
    const branch = trunkRoute.branches?.find(item => item.id === branchId)
    if (!branch) return
    const nested = branchSubtree(trunkRoute, branchId).size - 1
    if (editStoredRoute(current => removeBranch(current, branchId), null)) {
      setSelected(null)
      setMode('select')
      setMessage(`${branchLabel(trunkRoute, branch)}${nested ? `와 하위 분기 ${nested}개` : ''}를 삭제했습니다. 실행 취소로 되돌릴 수 있습니다.`)
    }
  }
  const editRoute = (edit: (route: ScenarioRoute) => ScenarioRoute, dragging = false) => editScenario(current => updateRoute(current, draft => { draft.routes[0] = edit(draft.routes[0]) }), dragging)
  const linkVirtualStation = (routeId: string, stationId: string) => {
    if (selected?.kind !== 'station') return
    if (editingBranchId) { setMessage('분기 구간의 역은 아직 다른 가상 노선과 환승 연결할 수 없습니다.'); return }
    const source = route.stations[selected.index]
    if (source && editScenario(current => linkInterchange(current, route.id, source.id, routeId, stationId))) {
      setMode('select')
      setMessage('환승역으로 연결했습니다. 역을 옮기면 연결된 노선도 함께 움직입니다.')
    }
  }
  const unlinkVirtualStation = () => {
    if (selected?.kind !== 'station') return
    const source = route.stations[selected.index]
    if (source && editScenario(current => unlinkInterchange(current, route.id, source.id))) setMessage('선택한 역의 가상 환승 연결을 해제했습니다.')
  }
  const selectVirtualStation = (routeId: string, stationId: string) => {
    const target = scenario.routes.find(item => item.id === routeId)
    if (!target) return
    const index = stationIndexById(target, stationId)
    if (index < 0) return
    resetColorSession(); activeBranchRef.current = null; setActiveBranchId(null); setActiveRouteId(routeId); setSelected({ kind: 'station', index }); setMode('select'); setSelectedExistingStationId(null); setRightCollapsed(false)
  }
  const addVertex = (point: Coordinate) => {
    if (pendingBranchFrom) { createBranch(point); return }
    // 분기의 첫 점은 분기역이라 앞쪽으로 이어 그릴 수 없다.
    const atStart = !editingBranchId && selected?.kind === 'vertex' && selected.index === 0 && (route.alignment?.anchors.length ?? route.geometry.coordinates.length) > 1
    if (editRoute(current => atStart ? prependAnchor(current, point) : appendAnchor(current, point))) {
      const count = historyRef.current.current.routes[0].alignment!.anchors.length
      setSelected({ kind: 'vertex', index: atStart ? 0 : count - 1 })
    }
  }
  const addMiddleAnchor = (index: number, point: Coordinate) => {
    if (pendingBranchFrom) { createBranch(point); return }
    if (editRoute(current => insertAnchor(current, index, point))) {
      setSelected({ kind: 'vertex', index: index + 1 }); setMode('select'); setRightCollapsed(false)
      setMessage('선 중간에 앵커를 추가했습니다. 드래그해 선형을 조정하세요.')
    }
  }
  const changeShape = (shape: 'straight' | 'curve' | 's') => {
    const index = selectedSegmentIndex(route, selected)
    if (index === null) return
    const hadRoad = hasRoadPath(route, index)
    if (editRoute(current => setSegmentShape(current, index, shape))) {
      setSelected({ kind: 'segment', index })
      setMessage(`${hadRoad ? '도로 참고 경로를 해제하고 ' : ''}${shape === 's' ? 'S자 곡선으로 바꿨습니다. 두 손잡이로 모양을 바꾸세요.' : shape === 'curve' ? '곡선으로 바꿨습니다. 손잡이로 모양을 바꾸세요.' : '직선으로 바꿨습니다.'}`)
    }
  }
  const applyCostStudy = (study: RouteCostStudy) => {
    if (editRoute(current => ({ ...current, costStudy: parseRouteCostStudy(study) }))) setMessage('공사비 근거와 구간 분류를 적용했습니다.')
  }
  const suggestStations = (settings: { maxStations: number; minSpacingMetres: number }) => {
    const study = historyRef.current.current.demandStudy
    if (!study) { setMessage('먼저 수요 비교 자료를 적용해 주세요.'); return }
    let count = 0
    const applied = editRoute(current => {
      const result = suggestDemandStations(current, study, baseline, settings)
      if (!result.addedStationIds.length) throw Error('현재 자료와 역세권·역간 거리 가정에서 추가할 후보가 없습니다.')
      count = result.addedStationIds.length
      const dataset = study.dataset
      const runs = parseStationProposalRuns([...(current.stationProposalRuns ?? []), { createdAt: new Date().toISOString(), source: { name: dataset.sourceName, url: dataset.sourceUrl, date: dataset.sourceDate, year: dataset.year, metric: dataset.metric, fileSha256: study.fileSha256 }, settings: { ...settings, catchmentMetres: study.catchmentMetres }, addedStationIds: result.addedStationIds }])
      return { ...result.route, stationProposalRuns: runs }
    })
    if (applied) { setSelected(null); setMessage(`수요 자료를 기준으로 정차역 후보 ${count}개를 추가했습니다. 실제 입지는 별도 검토가 필요합니다.`) }
  }
  const dragSelection = (target: DragTarget, point: Coordinate, isAnchorNear?: NearTest) => {
    if (target.kind === 'station') {
      if (dragStationId.current === null) dragStationId.current = route.stations[target.index]?.id ?? null
      const station = historyRef.current.current.routes[0].stations.find(item => item.id === dragStationId.current)
      if (station?.interchangeId) { editScenario(current => moveInterchangeStation(current, current.routes[0].id, station.id, point), true); return }
    }
    const translated = editRoute(route => {
      if (target.kind === 'route') {
        const original = (dragOriginal.current ?? historyRef.current.current).routes[0]
        return translateRoute(original, [point[0] - target.origin[0], point[1] - target.origin[1]])
      }
      if (!isCoordinate(point)) throw Error('지원 범위 밖입니다. 지도 안의 위치를 선택해 주세요.')
      if (target.kind === 'vertex') return moveAnchor(route, target.index, point)
      if (target.kind === 'control') return moveCurveHandle(route, target.index, point, target.handle ?? 0)
      if (dragStationId.current === null) dragStationId.current = route.stations[target.index]?.id ?? null
      const index = stationIndexById(route, dragStationId.current)
      return moveStation(route, index >= 0 ? index : target.index, point, isAnchorNear)
    }, true)
    if (translated && target.kind === 'route') {
      const cleared = dragOriginal.current?.routes[0].alignment?.paths?.filter(path => path !== null).length ?? 0
      if (cleared) setMessage(`도로 따라가기 구간 ${cleared}개를 해제했습니다. 다시 적용해 주세요.`)
    }
  }
  const PLACEMENT_MESSAGE: Record<StationPlacement, string> = {
    snapped: '선 위에 역을 추가했습니다.',
    anchor: '앵커 위치에 역을 추가했습니다.',
    'extended-start': '선을 시작 쪽으로 늘리고 새 끝에 역을 추가했습니다. 선에서 멀리 클릭하면 계속 늘리고, 선 가까이 클릭하면 선 위에 역을 놓고 선택 도구로 돌아갑니다.',
    'extended-end': '선을 끝 쪽으로 늘리고 새 끝에 역을 추가했습니다. 선에서 멀리 클릭하면 계속 늘리고, 선 가까이 클릭하면 선 위에 역을 놓고 선택 도구로 돌아갑니다.',
    started: '첫 점과 역을 놓았습니다. 다음 위치를 클릭하면 선이 이어집니다.',
  }
  const addStation = (point: Coordinate, isNear: NearTest, isAnchorNear?: NearTest) => {
    const id = crypto.randomUUID()
    let placement: StationPlacement | null = null
    if (!editRoute(current => { const placed = placeStation(current, point, isNear, { id, name: `새 역 ${current.stations.length + 1}` }, isAnchorNear); placement = placed.placement; return placed.route }) || !placement) return
    const index = stationIndexById(historyRef.current.current.routes[0], id)
    setSelected(index >= 0 ? { kind: 'station', index } : null)
    setSelectedExistingStationId(null)
    setMessage(PLACEMENT_MESSAGE[placement])
    // 선 위에 붙인 추가는 한 번으로 끝내고, 앵커를 덧붙인 추가(선 그리기 중)는 이어서 찍을 수 있게 역 추가 도구를 유지한다.
    if (placement === 'snapped' || placement === 'anchor') setMode('select')
  }
  const attachSelectedStation = () => {
    if (selected?.kind !== 'station') return
    const index = selected.index
    if (editRoute(current => attachStation(current, index))) setMessage('선택한 역을 선 위 가장 가까운 점에 붙였습니다.')
  }
  const changeCurved = (curved: boolean) => {
    const index = selectedSegmentIndex(route, selected)
    if (index === null) return
    const hadRoad = hasRoadPath(route, index)
    if (editRoute(route => setSegmentCurved(route, index, curved))) {
      setSelected({ kind: 'segment', index })
      setMessage(`${hadRoad ? '도로 참고 경로를 해제하고 ' : ''}${curved ? '곡선으로 바꿨습니다. 곡선 중점 손잡이를 당겨 구간을 구부려 보세요.' : '선택한 구간을 직선으로 바꿨습니다.'}`)
    }
  }
  const road = useRoadFollow({
    scenario, segment: selectedSegmentIndex(route, selected), theme,
    find: (a, b, signal, onPhase) => findRoadPath(roadStore, a, b, signal, onPhase),
    apply: (index, path, base) => {
      if (historyRef.current.current !== base) return false
      let message = ''
      if (!editRoute(current => { const result = applyRoadCurves(current, index, path); message = roadCurveMessage(result.fit, routeMinCurveRadius(current), result.moved); return result.route })) return false
      setSelected({ kind: 'segment', index })
      return message
    },
    onMessage: setMessage,
  })
  const removeSelected = () => {
    if (!selected) {
      if (selectedExistingStationId) setMessage('기준망 역은 읽기 전용이며 삭제할 수 없습니다.')
      return
    }
    if (selected.kind === 'segment') {
      setMessage('선 구간은 삭제할 수 없습니다. 선형 점을 선택해 경로를 조정하세요.')
      return
    }
    const target = selected
    if (editRoute(route => target.kind === 'vertex' ? removeAnchor(route, target.index) : target.kind === 'control' ? setSegmentCurved(route, target.index, false) : { ...route, stations: route.stations.filter((_station, index) => index !== target.index) })) {
      setSelected(null)
      if (target.kind === 'station') {
        setMode('select')
        setMessage('역을 삭제했습니다.')
      }
    }
  }

  useEditorKeys({ mapRef, undo, redo, canUndo: !!history.past.length, canRedo: !!history.future.length, viewing, dragging: dragOriginal, setMode, canDelete: !!selected || !!selectedExistingStationId, onDelete: removeSelected })

  const shellClass = ['app-shell', leftCollapsed && 'left-collapsed', rightCollapsed && 'right-collapsed', `mobile-${visibleMobilePanel(mobilePanel, viewing)}`].filter(Boolean).join(' ')
  // 좁은 화면의 전환 막대로 고른 패널은 데스크톱에서 접어 둔 상태여도 펼쳐 보인다(#89).
  // 내 노선 판에서 목록·검색 결과를 고르면 선택 속성 판으로 넘어가 결과를 바로 보인다(데스크톱에는 영향 없음).
  const showSelectionSheet = () => setMobilePanel(panel => panel === 'route' ? 'selection' : panel)
  const changeMobilePanel = (panel: MobilePanel) => { setMobilePanel(panel); if (panel === 'layers') setLeftCollapsed(false); if (panel === 'route' || panel === 'selection') setRightCollapsed(false) }
  return <div className={shellClass}>
    {showOperations && <Suspense fallback={<Modal title="운행·대안 분석" closeLabel="분석 닫기" onClose={() => setShowOperations(false)}><p role="status">분석 화면을 여는 중입니다.</p></Modal>}><OperationsDialog scenario={storedHistory.current} onApply={applyOperations} onClose={() => setShowOperations(false)}/></Suspense>}
    <header className="topbar">
      <div className="brand"><BrandHeader/></div>
      <div className="top-actions">
        <button className="action" onClick={() => { selectSection(null); setShowGenerate(true) }} title="제안 노선 설계"><Route size={16} aria-hidden="true"/><span>제안 노선 설계</span></button>
        <button className="action" onClick={() => setShowOperations(true)} title="운행·대안 분석" aria-label="운행·대안 분석"><ChartNoAxesCombined size={16} aria-hidden="true"/><span>운행·대안 분석</span></button>
        <FileMenu onOpen={() => setShowSaved(true)} onImport={() => fileRef.current?.click()} onExportJson={() => downloadScenario(storedHistory.current)} onExportImage={openImageExport}/>
        {status.tone !== 'none' && <span className={`save-status ${status.tone}`} role="status" title={status.text}><span className="save-status-dot" aria-hidden="true"/><span className="save-status-text">{status.text}</span></span>}
        <button className="action primary" onClick={handleSave} disabled={busy} title="저장"><Save size={16} aria-hidden="true"/><span>저장</span></button>
        <button className="icon-button theme-toggle" onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'} title={theme === 'dark' ? '라이트 모드' : '다크 모드'}>{theme === 'dark' ? <Sun size={17} aria-hidden="true"/> : <Moon size={17} aria-hidden="true"/>}</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void handleImport(file) }} />
      </div>
    </header>
    <main className={soloLine ? 'map-stage solo' : 'map-stage'}>
      <MapCanvas scenario={scenario} selected={selected} stationNameMode={stationNameMode} viewing={viewing} baseline={baseline} visible={visible} soloLineId={soloLine?.id ?? null} selectedLineId={visibleSelectedLineId} selectedExistingStationId={selectedExistingStationId} theme={theme} mode={mode} mapRef={mapRef} onAddVertex={addVertex} onInsertAnchor={addMiddleAnchor} onConnectVirtual={linkVirtualStation} onSelectVirtualStation={selectVirtualStation} onSelectRoute={selectRoute} onSelectBranch={selectSection} onAddStation={addStation} onConnect={id => { connectExistingStation(id) }} onSelect={selection => { setSelected(selection); if (selection) { setSelectedExistingStationId(null); setRightCollapsed(false) } if (selection?.kind === 'station') revealSelectedStation(route.stations[selection.index]?.id) }} onSelectExistingStation={selectExistingStation} onDragStart={() => { dragCount.current++; dragOriginal.current = historyRef.current.current; dragRecorded.current = false; dragStationId.current = null; dragError.current = null }} onDragEnd={() => { dragOriginal.current = null; dragRecorded.current = false; dragStationId.current = null }} onDrag={dragSelection} onMessage={setMessage}/>
      <div className="editor-controls">
      <EditorToolbar viewing={viewing} canConnect={selected?.kind === 'station'} mode={mode} setMode={setMode} canUndo={!!history.past.length} canRedo={!!history.future.length} undo={undo} redo={redo}/>
      <MapViewControls stationNameMode={stationNameMode} onStationNameMode={setStationNameMode} viewing={viewing} scenario={scenario} onSelectRoute={selectRoute} onViewing={() => { if (!viewing) { road.cancel(ROAD_CANCEL_MESSAGE); setMobilePanel(panel => visibleMobilePanel(panel, true)) } resetColorSession(); setMode('select'); setViewing(value => !value) }}/>
      {soloLine && <SoloChip line={soloLine} onExit={() => setSoloLineId(null)}/>}
      </div>
      {!viewing && pendingBranchFrom && <div className="editor-hint" role="status">분기가 갈라질 방향으로 지도를 클릭하세요 · Esc 취소</div>}
      {!viewing && mode === 'connect' && <div className="editor-hint">연결할 기존 역 또는 다른 노선의 가상 역을 선택하세요</div>}
      {message && <div className="status-toast" role="status" aria-live="polite">{message}</div>}
    </main>
    <LayerPanel baseline={baseline} virtualLineColor={routeColor(route)} visible={visible} toggle={() => {}} selectedLineId={selectedLineId} selectLine={selectLine} soloLineId={soloLine?.id ?? null} setSoloLine={setSoloLine} collapsed={leftCollapsed} onToggleCollapsed={() => setLeftCollapsed(value => !value)}/>
    {!viewing && <InspectorPanel onChangeMinCurveRadius={radius => { if (radius === null || isMinCurveRadius(radius)) editRoute(current => { const { minCurveRadius: _old, ...rest } = current; return radius === null ? rest : { ...rest, minCurveRadius: radius } }) }} sections={{ branches: (trunkRoute.branches ?? []).map(branch => ({ id: branch.id, label: branchLabel(trunkRoute, branch), name: branch.name ?? '' })), activeBranchId: editingBranchId, pending: !!pendingBranchFrom, canAdd: (trunkRoute.branches?.length ?? 0) < MAX_ROUTE_BRANCHES, onSelect: selectSection, onStart: startBranch, onRename: changeBranchName, onDelete: () => { if (editingBranchId) setConfirmBranchDelete(editingBranchId) } }} onAddRoute={addRoute} onDeleteRoute={deleteRoute} onSelectRoute={selectRoute} canAddRoute={scenario.routes.length < MAX_SCENARIO_ROUTES} scenario={scenario} baseline={baseline} mode={mode} selected={selected} selectedExistingStationId={selectedExistingStationId} warnings={warnings} canRetryTiles={hasTileFailure(obstacles, tileSegments)} onRetryTiles={() => tileStore.retryFailed()} onApplyCostStudy={applyCostStudy} onSuggestStations={suggestStations} onSelectStation={index => { showSelectionSheet(); const station = route.stations[index]; setSelected({ kind: 'station', index }); setSelectedExistingStationId(null); if (mapRef.current) reveal(station.coordinate, Math.max(mapRef.current.getZoom(), 14)) }} onSelectExistingStation={id => { showSelectionSheet(); selectExistingStation(id) }} onChangeScenarioName={name => commit(s => updateRoute(s, draft => { draft.name = name }))} onChangeRouteName={name => commit(s => updateRoute(s, draft => { draft.routes[0].name = name }))} onChangeRouteColor={routeColorSession.change} onCommitRouteColor={resetColorSession} onChangeStationName={name => { if (selected?.kind === 'station') editRoute(current => ({ ...current, stations: current.stations.map((station, index) => index === selected.index ? { ...station, name } : station) })) }} onRemove={removeSelected} onSetCurved={changeCurved} onSetShape={changeShape} onInsertAnchor={() => { const index = selectedSegmentIndex(route, selected); if (index !== null) addMiddleAnchor(index, pointAtRatio(routeSegments(route)[index], .5)) }} onContinueDrawing={() => setMode('draw')} onLinkVirtual={linkVirtualStation} onUnlinkVirtual={unlinkVirtualStation} onConnectExisting={() => setMode('connect')} roadStatus={road.status} onFollowRoad={() => { void road.start() }} onCancelRoad={() => road.cancel(ROAD_CANCEL_MESSAGE)} onAttachStation={attachSelectedStation} onDisconnect={() => commit(s => updateRoute(s, draft => { if (selected?.kind === 'station') delete draft.routes[0].stations[selected.index].connectsToStationId }))} onWarningClick={(warning: Warning) => { if (warning.location) reveal(warning.location, 15) }} collapsed={rightCollapsed} onToggleCollapsed={() => setRightCollapsed(value => !value)}/>}
    <MobilePanelTabs value={mobilePanel} onChange={changeMobilePanel} viewing={viewing} hasSelection={!!selected || !!selectedExistingStationId}/>
    {imageExport && <ExportImageDialog blockReason={exportBlockReason(trunkRoute.geometry.coordinates)} hasBranches={scenarioHasBranches(routeScenario)} schematicBlockReason={exportBlockReason(trunkRoute.geometry.coordinates, 'schematic', trunkRoute.stations)} excludedStationCount={trunkRoute.stations.filter(station => !station.along).length} networkBlockReason={exportScopeBlockReason(routeScenario, 'network', 'map')} networkSchematicBlockReason={exportScopeBlockReason(routeScenario, 'network', 'schematic')} highlightBlockReason={exportScopeBlockReason(routeScenario, 'highlight', 'schematic')} networkExcludedStationCount={routeScenario.routes.reduce((n, item) => n + item.stations.filter(station => !station.along).length, 0)} networkExcludedRouteCount={routeScenario.routes.filter(item => item.stations.filter(station => station.along).length < 2).length} routeCount={routeScenario.routes.length} viewport={imageExport.viewport} busy={imageExport.busy} error={imageExport.error} onPreview={prepareImagePreview} onExport={(options, prepared) => { void handleImageExport(options, prepared) }} onClose={closeImageExport}/>}
    {showGenerate && <ProposalDialog baseline={baseline} scenario={scenario} onClose={() => setShowGenerate(false)} apply={(next, base) => { if (historyRef.current.current !== base) return false; const proposed = next.routes[base.routes.length]; commit(() => next); if (proposed) { setActiveRouteId(proposed.id); const points = proposed.geometry.coordinates; if (points.length) { const xs = points.map(p => p[0]), ys = points.map(p => p[1]); mapRef.current?.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: 80, duration: 500 }) } } setSelected(null); setMessage(proposed ? '원 제안 선형을 보존한 설계안을 추가했습니다.' : '수요 비교 자료와 역세권 가정을 적용했습니다.'); return true }}/>}
    {confirmBranchDelete && (() => {
      const branch = trunkRoute.branches?.find(item => item.id === confirmBranchDelete)
      if (!branch) return null
      const subtree = branchSubtree(trunkRoute, branch.id)
      const stationCount = (trunkRoute.branches ?? []).filter(item => subtree.has(item.id)).reduce((n, item) => n + item.stations.length, 0)
      const close = () => setConfirmBranchDelete(null)
      return <Modal title="분기 삭제" description={`${branchLabel(trunkRoute, branch)}${subtree.size > 1 ? `와 여기서 갈라진 하위 분기 ${subtree.size - 1}개` : ''}, 그 안의 역 ${stationCount}개를 함께 지웁니다. 실행 취소로 되돌릴 수 있습니다.`} closeLabel="분기 삭제 취소" onClose={close} footer={<><button className="text-button" onClick={close}>취소</button><button className="danger-button" onClick={() => { close(); deleteBranch(branch.id) }}>분기 삭제</button></>}><p className="small-note">본선과 다른 분기는 그대로 남습니다.</p></Modal>
    })()}
    {showSaved && <Modal title="저장된 작업" description="이 브라우저에 저장된 시나리오입니다. 다른 기기에서는 JSON 파일을 가져오세요." onClose={() => setShowSaved(false)}>
      <button className="new-button modal-primary" onClick={() => { const blank = blankScenario(baseline.coverage?.asOf ?? 'unavailable'); replace(blank); setSaveBase({ key: scenarioKey(blank), savedAt: null, source: 'new' }); setShowSaved(false) }}><Plus size={16} aria-hidden="true"/>새 시나리오</button>
      {saved.length ? saved.map(item => <div className="saved-row" key={item.id}><span><strong>{item.name}</strong><small>{new Date(item.updatedAt).toLocaleString('ko-KR')}</small></span><button onClick={() => { const converted = convertScenarioRoadPaths(item); replace(converted.scenario); setSaveBase({ key: scenarioKey(item), savedAt: item.updatedAt, source: 'saved' }); setShowSaved(false); const note = roadPathConversionMessage(converted); if (note) setMessage(note) }}>열기</button><button onClick={async () => { const copy = cloneScenario(item); copy.id = crypto.randomUUID(); copy.name = `${copy.name} 복제`; copy.updatedAt = new Date().toISOString(); try { await saveScenario(copy); await refreshSaved(); replace(copy); setSaveBase({ key: scenarioKey(copy), savedAt: copy.updatedAt, source: 'saved' }); setShowSaved(false) } catch (error) { setMessage(error instanceof Error ? error.message : '복제에 실패했습니다.') } }}>복제</button></div>) : <p className="empty-note">저장된 작업이 없습니다.</p>}
    </Modal>}
  </div>
}

export default App
