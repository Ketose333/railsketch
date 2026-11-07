import CostReview from './CostReview'
import type { RouteCostStudy } from '../lib/proposalCosts'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, CircleHelp, GitBranch, LoaderCircle, Plus, RefreshCw, Route, Search, Signpost, Trash2, TriangleAlert, X } from 'lucide-react'
import type { Baseline } from '../lib/baseline'
import { searchStations } from '../lib/stationSearch'
import { MAX_ALIGNMENT_POINTS, routeAlignment, segmentShape, selectedSegmentIndex } from '../lib/alignment'
import { DEFAULT_MIN_CURVE_RADIUS, isBelowMinRadius, MIN_CURVE_RADIUS_RANGE, routeMinCurveRadius, segmentMinRadius } from '../lib/roadCurve'
import TransferEditor from './TransferEditor'
import { MAX_SCENARIO_ROUTES, routeColor } from '../lib/scenario'
import { MAX_ROUTE_STATIONS } from '../lib/stationEditing'
import { limitMeter } from '../lib/editorStatus'
import { contrastTextColor } from '../lib/colorContrast'
import { VISUAL_TOKENS } from '../config'
import type { Mode } from './EditorToolbar'
import RailIcon from './RailIcon'
import PlanningReview from './PlanningReview'
import type { RoadStatus } from '../lib/useRoadFollow'
import type { BaselineStation, RailLine, Scenario, ScenarioStation, Warning, Coordinate } from '../types'

export type PointDragTarget = { kind: 'vertex' | 'station' | 'control'; index: number; handle?: number }
export type DragTarget = PointDragTarget | { kind: 'route'; origin: Coordinate }
export type Selected = PointDragTarget | { kind: 'segment'; index: number } | null
/** 노선 분기 편집(#99 2단계) 조작. activeBranchId 가 null 이면 본선을 편집 중이다. */
export type SectionControls = { branches: { id: string; label: string; name: string }[]; activeBranchId: string | null; pending: boolean; canAdd: boolean; onSelect: (branchId: string | null) => void; onStart: () => void; onRename: (name: string) => void; onDelete: () => void }
type Props = { onChangeMinCurveRadius?: (radius: number | null) => void; sections?: SectionControls; scenario: Scenario; baseline: Baseline; mode: Mode; selected: Selected; selectedExistingStationId: string | null; warnings: Warning[]; canRetryTiles: boolean; canAddRoute: boolean; onAddRoute: () => void; onDeleteRoute: () => void; onSelectRoute: (id: string) => void; onRetryTiles: () => void; onApplyCostStudy?: (study: RouteCostStudy) => void; onSuggestStations?: (settings: { maxStations: number; minSpacingMetres: number }) => void; onSelectStation: (index: number) => void; onSelectExistingStation: (id: string) => void; onChangeScenarioName: (name: string) => void; onChangeRouteName: (name: string) => void; onChangeRouteColor?: (color: string) => void; onCommitRouteColor?: () => void; onChangeStationName: (name: string) => void; onRemove: () => void; onSetCurved?: (curved: boolean) => void; onSetShape?: (shape: 'straight' | 'curve' | 's') => void; onInsertAnchor?: () => void; onContinueDrawing?: () => void; onLinkVirtual?: (routeId: string, stationId: string) => void; onUnlinkVirtual?: () => void; onConnectExisting?: () => void; roadStatus?: RoadStatus; onFollowRoad?: () => void; onCancelRoad?: () => void; onAttachStation?: () => void; onDisconnect: () => void; onWarningClick: (warning: Warning) => void; collapsed: boolean; onToggleCollapsed: () => void }
const lineNames = (station: BaselineStation, lines: RailLine[]) => station.lineIds.map(id => lines.find(line => line.id === id)?.name ?? '노선명 미확인')

export function StationSearchResults({ stations, lines, selectedId, onSelect }: { stations: BaselineStation[]; lines: RailLine[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return <div className="existing-search-results" aria-label="기존 역 검색 결과">{stations.length ? stations.map(station => <button key={station.id} data-station-id={station.id} className={station.id === selectedId ? 'selected' : ''} onClick={() => onSelect(station.id)}><strong>{station.name}</strong><small>{lineNames(station, lines).join(', ') || '소속 노선 미확인'} ({station.coordinate ? '지도 위치 있음' : '좌표 없음'})</small></button>) : <p className="empty-note">일치하는 역이 없습니다.</p>}</div>
}
/**
 * 가상 노선 색상 선택(input type=color + 선 미리보기). 선택기를 움직이는 동안 들어오는 연속 input 은 onChange,
 * 한 번의 선택이 끝났을 때(native change·blur)는 onCommit 으로 알려 App 이 하나의 undo 로 묶게 한다.
 */
export function RouteColorField({ color, onChange, onCommit }: { color: string; onChange?: (color: string) => void; onCommit?: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const commitRef = useRef(onCommit)
  commitRef.current = onCommit
  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    const commit = () => commitRef.current?.()
    input.addEventListener('change', commit)
    return () => input.removeEventListener('change', commit)
  }, [])
  const hex = color.toUpperCase()
  return <label className="field-label route-color-field">노선 색상<span className="route-color-row">
    <span className="route-color-preview" data-color={hex} style={{ backgroundColor: color }} aria-hidden="true"/>
    <input ref={inputRef} type="color" value={color.toLowerCase()} disabled={!onChange} aria-label="가상 노선 색상 선택" onChange={event => onChange?.(event.target.value)} onBlur={() => onCommit?.()}/>
    <code className="route-color-hex">{hex}</code>
  </span></label>
}
/** 분기 이름은 입력을 마칠 때(포커스 이동·Enter) 한 번에 바꿔 실행 취소가 글자마다 쌓이지 않게 한다. Esc 는 되돌린다. */
export function BranchNameField({ name, placeholder, onRename }: { name: string; placeholder: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState(name)
  useEffect(() => { setDraft(name) }, [name])
  const commit = () => { if (draft.trim() !== name) onRename(draft) }
  return <label className="field-label">분기 이름<input value={draft} maxLength={100} placeholder={placeholder} onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); else if (event.key === 'Escape') { setDraft(name); event.stopPropagation() } }}/></label>
}
/** 노선 최소 곡선 반경(#114). 입력을 마칠 때 한 번 바꾸고, 비우면 기본값으로 돌아간다. */
export function MinCurveRadiusField({ value, onChange }: { value: number | undefined; onChange?: (radius: number | null) => void }) {
  const text = value === undefined ? '' : String(value)
  const [draft, setDraft] = useState(text)
  const [error, setError] = useState(false)
  useEffect(() => { setDraft(text); setError(false) }, [text])
  const commit = () => {
    const trimmed = draft.trim()
    if (trimmed === text) return
    const radius = trimmed === '' ? null : Number(trimmed)
    if (radius !== null && !(Number.isFinite(radius) && radius >= MIN_CURVE_RADIUS_RANGE[0] && radius <= MIN_CURVE_RADIUS_RANGE[1])) { setError(true); return }
    setError(false)
    onChange?.(radius)
  }
  return <div className="min-radius-field"><label className="field-label">최소 곡선 반경(m)<input type="number" inputMode="numeric" min={MIN_CURVE_RADIUS_RANGE[0]} max={MIN_CURVE_RADIUS_RANGE[1]} step={1} value={draft} placeholder={String(DEFAULT_MIN_CURVE_RADIUS)} disabled={!onChange} aria-invalid={error} aria-describedby="min-radius-note" onChange={event => setDraft(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }}/></label>
    <small id="min-radius-note" className={error ? 'small-note warn-text' : 'small-note'}>{error ? `${MIN_CURVE_RADIUS_RANGE[0]}~${MIN_CURVE_RADIUS_RANGE[1]}m 사이로 입력해 주세요.` : `비우면 ${DEFAULT_MIN_CURVE_RADIUS}m(전기동차전용선, 「철도의 건설기준에 관한 규정」 제6조). 곡선이 이보다 급하면 검토 결과에 알립니다.`}</small>
  </div>
}
const ROAD_PHASE_LABEL = { index: '도로 색인 확인 중', tiles: '주변 도로 자료 읽는 중', search: '도로 경로 찾는 중' } as const
/** 선택 구간을 주요도로에 맞추는 버튼(#59). 진행 중에는 단계와 취소를, 적용 뒤에는 한계 고지를 보여 준다. */
export function RoadFollowControl({ active, busy, phase, onFollow, onCancel }: { active: boolean; busy: boolean; phase: keyof typeof ROAD_PHASE_LABEL | null; onFollow?: () => void; onCancel?: () => void }) {
  return <div className="road-follow">
    {busy ? <div className="road-progress" role="status"><LoaderCircle className="spin" size={14} aria-hidden="true"/><span>{phase ? ROAD_PHASE_LABEL[phase] : '준비 중'}…</span><button className="text-button" onClick={onCancel} disabled={!onCancel}><X size={13} aria-hidden="true"/>취소</button></div>
      : <button className={active ? 'road-button active' : 'road-button'} disabled={!onFollow} onClick={onFollow}><Signpost size={14} aria-hidden="true"/>도로에 맞춰 곡선 그리기</button>}
    <p className="small-note">두 앵커 사이 주요 도로(OpenStreetMap, 2026-09-28 기준)를 안내선으로 삼아, 꺾이는 곳마다 노선의 최소 곡선 반경 이상의 곡선과 S자 곡선을 넣습니다. 결과는 손잡이로 다듬을 수 있는 참고 형상이며, 높낮이와 시공 가능성은 따지지 않습니다.</p>
  </div>
}
/** 선택한 가상 역이 선 위에 있는지 알리고, 선 밖 역이면 선에 붙이는 버튼을 준다(#68). 선이 없으면 버튼은 비활성. */
export function StationLineStatus({ onLine, hasLine, onAttach, interchange = false }: { onLine: boolean; hasLine: boolean; onAttach?: () => void; interchange?: boolean }) {
  if (interchange) return <p className="small-note">환승역을 끌면 연결된 노선의 앵커도 함께 이동합니다. 겹친 앵커는 Shift를 누르고 선택하세요.</p>
  if (onLine) return <p className="small-note">선에 붙은 역입니다. 끌면 선을 따라 이동합니다. 겹친 앵커는 Shift를 누르고 선택하세요.</p>
  return <div className="station-attach">
    <p className="small-note">선 밖 역입니다. 선을 고쳐도 따라 움직이지 않습니다.</p>
    <button className="text-button" disabled={!hasLine || !onAttach} onClick={onAttach}><Route size={13} aria-hidden="true"/>선에 붙이기</button>
    {!hasLine && <p className="small-note">먼저 노선을 두 점 이상 그려 주세요.</p>}
  </div>
}
/** Keep useful non-source details; source credits and shared 2D limits are shown once below the list. */
export function warningSummary(evidence: string): string {
  return evidence
    .replace(/, OSM way [^.]+\./g, '')
    .replace(/^[^.]*\(\d{4}-\d{2}-\d{2}\),?\s*/g, '')
    .replace(/(?:OpenStreetMap contributors(?: \/ Geofabrik| \(Geofabrik 추출\))?|Geofabrik|OSM)\([^)]*\)\.?/g, '')
    .replace(/높이와 터널 정보가 없어 실제 충돌은 판정할 수 없습니다\./g, '')
    .replace(/수직 위치가 없어 실제 간섭은 판정할 수 없습니다\./g, '')
    .replace(/출처:\s*https?:\/\/\S+/g, '')
    .replace(/검사 범위 WGS84 \[[^\]]+\]\./g, '자료의 조사 범위를 벗어났습니다.')
    .replace(/\(예: [^)]*\)/g, '')
    .replace(/연속한 세 점의 방향 변화만 계산했습니다\./g, '')
    .replace(/[,.;·\s]+/g, ' ')
    .trim()
}

type WarningGroup = { key: string; label: string; severity: Warning['severity']; warnings: Warning[] }

function warningGroup(warning: Warning): { key: string; label: string } {
  if (warning.id.startsWith('cross-')) return { key: 'track-crossing', label: '기존 선로와 평면 교차' }
  if (warning.id.startsWith('obstacle-')) {
    const building = warning.message.startsWith('건물') || warning.id.includes('-building')
    return { key: building ? 'building-crossing' : 'waterway-crossing', label: building ? '건물과 평면 교차' : '하천과 평면 교차' }
  }
  if (warning.id.startsWith('radius-')) return { key: 'curve-radius', label: '최소 곡선 반경보다 급한 곡선' }
  if (warning.type === 'sharp_turn' || warning.id.startsWith('turn-')) return { key: 'sharp-turn', label: '급격한 방향 변화' }
  return { key: `${warning.type}:${warning.message}`, label: warning.message }
}

export function groupWarnings(warnings: Warning[]): WarningGroup[] {
  const groups = new Map<string, WarningGroup>()
  for (const warning of warnings) {
    const { key, label } = warningGroup(warning)
    const group = groups.get(key)
    if (group) group.warnings.push(warning)
    else groups.set(key, { key, label, severity: warning.severity, warnings: [warning] })
  }
  return [...groups.values()]
}

export function WarningCard({ warning, onSelect }: { warning: Warning; onSelect: (warning: Warning) => void }) {
  // 이전 계산 결과를 전달받아도 이 두 안내의 경로와 오류 원인은 상세에 노출하지 않는다.
  if (warning.id === 'buildings-unavailable' || warning.id.startsWith('building-tiles-') || warning.id === 'underground-unavailable') {
    const message = warning.id === 'underground-unavailable' ? '매설물 위치와 깊이 자료가 없습니다.' : '건물 자료를 읽지 못했습니다.'
    return <div className={`warning ${warning.severity}`}><button className="warning-pick" onClick={() => onSelect(warning)}><span className="warning-icon"><CircleHelp size={14} aria-hidden="true"/></span><span><strong>{message}</strong></span></button></div>
  }
  const summary = warningSummary(warning.evidence)
  return <div className={`warning ${warning.severity}`}><button className="warning-pick" onClick={() => onSelect(warning)}><span className="warning-icon">{warning.severity === 'unknown' ? <CircleHelp size={14} aria-hidden="true"/> : <TriangleAlert size={14} aria-hidden="true"/>}</span><span><strong>{warning.message}</strong>{summary && <small>{summary}</small>}</span></button></div>
}

function WarningGroupCard({ group, onSelect }: { group: WarningGroup; onSelect: (warning: Warning) => void }) {
  if (group.warnings.length === 1) return <WarningCard warning={group.warnings[0]} onSelect={onSelect}/>
  const located = group.warnings.filter(warning => warning.location)
  const unlocated = group.warnings.filter(warning => !warning.location)
  const first = located[0] ?? group.warnings[0]
  const heading = <><span className="warning-icon">{group.severity === 'unknown' ? <CircleHelp size={14} aria-hidden="true"/> : <TriangleAlert size={14} aria-hidden="true"/>}</span><span><strong>{group.label} · {located.length || group.warnings.length}건</strong>{!located.length && <small>세부 내용을 펼쳐 확인하세요.</small>}</span></>
  return <div className={`warning warning-group ${group.severity}`}>
    {located.length ? <button className="warning-pick" onClick={() => onSelect(first)}>{heading}</button> : <div className="warning-pick warning-group-summary">{heading}</div>}
    <details className="warning-locations">
      <summary>{located.length ? '위치별로 보기' : '세부 내용'}</summary>
      <div className="warning-location-list" role="region" aria-label={`${group.label} ${located.length ? '위치 목록' : '세부 내용'}`} tabIndex={0}>
        {located.map((warning, index) => {
          const detail = group.key === 'sharp-turn' || group.key === 'curve-radius' ? warning.message : /\((\d+)개 선로 조각\)/.exec(warning.message)?.[1]?.concat('개 선로 조각')
          return <button key={warning.id} className="warning-location" onClick={() => onSelect(warning)}>위치 {index + 1} · {warning.location![0].toFixed(4)}, {warning.location![1].toFixed(4)}{detail && ` · ${detail}`}</button>
        })}
        {unlocated.map(warning => <p className="warning-location-note" key={warning.id}><strong>{warning.message}</strong>{warningSummary(warning.evidence) && <small>{warningSummary(warning.evidence)}</small>}</p>)}
      </div>
    </details>
  </div>
}

export default function InspectorPanel({ onChangeMinCurveRadius, sections, scenario, baseline, mode, selected, selectedExistingStationId, warnings, canRetryTiles, canAddRoute, onAddRoute, onDeleteRoute, onSelectRoute, onRetryTiles, onApplyCostStudy, onSuggestStations, onSelectStation, onSelectExistingStation, onChangeScenarioName, onChangeRouteName, onChangeRouteColor, onCommitRouteColor, onChangeStationName, onRemove, onSetCurved, onSetShape, onInsertAnchor, onContinueDrawing, onLinkVirtual, onUnlinkVirtual, onConnectExisting, roadStatus = null, onFollowRoad, onCancelRoad, onAttachStation, onDisconnect, onWarningClick, collapsed, onToggleCollapsed }: Props) {
  const [stationQuery, setStationQuery] = useState('')
  const warningGroups = useMemo(() => groupWarnings(warnings), [warnings])
  const hasPlanarWarnings = warnings.some(warning => warning.type === 'planar_crossing')
  const route = scenario.routes[0]
  const color = routeColor(route)
  const badgeStyle = { backgroundColor: color, color: contrastTextColor(color) }
  const selectedStation: ScenarioStation | null = selected?.kind === 'station' ? route.stations[selected.index] : null
  const existingStation = baseline.stations.find(station => station.id === selectedExistingStationId)
  const searchResults = useMemo(() => searchStations(baseline.stations, baseline.lines, stationQuery), [baseline.stations, baseline.lines, stationQuery])
  const segmentIndex = selectedSegmentIndex(route, selected)
  const shape = segmentIndex === null ? 'straight' : segmentShape(route, segmentIndex)
  const curved = shape === 'curve'
  const roadActive = segmentIndex !== null && !!route.alignment?.paths?.[segmentIndex]
  // 선택한 곡선·S자 구간의 최소 곡률반경(#114). 계산할 수 없으면 표시하지 않는다.
  const segmentRadius = useMemo(() => { if (segmentIndex === null) return null; try { return segmentMinRadius(routeAlignment(route), segmentIndex) } catch { return null } }, [route, segmentIndex])
  const minRadius = routeMinCurveRadius(route)
  const roadBusy = roadStatus !== null && roadStatus.segment === segmentIndex
  const hasLine = (route.alignment?.anchors.length ?? route.geometry.coordinates.length) > 1
  const activeBranch = sections?.activeBranchId ? sections.branches.find(branch => branch.id === sections.activeBranchId) ?? null : null
  // 한도는 본선과 분기를 합친 노선 하나 기준이다(구간 뷰의 branches 에는 나머지 구간이 모두 들어 있다).
  const routeStations = route.stations.length + (route.branches ?? []).reduce((n, branch) => n + branch.stations.length, 0)
  const routePoints = route.geometry.coordinates.length + (route.branches ?? []).reduce((n, branch) => n + branch.geometry.coordinates.length, 0)
  return <aside className={collapsed ? 'panel right-panel collapsed' : 'panel right-panel'} aria-label="기존 역 조회 및 시나리오 편집">
    <div className="panel-heading">
      <RailIcon className="heading-tile" icon={Route} color={VISUAL_TOKENS.virtualIcon}/>
      <div><p className="eyebrow">시나리오 편집</p><h2>가상 노선</h2></div>
      <button className="icon-button collapse-button" onClick={onToggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? '시나리오 편집 펼치기' : '시나리오 편집 접기'} title={collapsed ? '펼치기' : '접기'}><ChevronDown size={16} aria-hidden="true"/></button>
    </div>
    {!collapsed && <div className="panel-body">
      <section className="route-management" aria-label="가상 노선 관리">
        <div className="section-title"><h3>노선 목록</h3><span className="count-pill">{scenario.routes.length}개</span></div>
        <label className="field-label">편집할 노선<select aria-label="편집할 가상노선" value={route.id} onChange={event => onSelectRoute(event.target.value)}>{scenario.routes.map((item, index) => <option key={item.id} value={item.id}>{item.name} ({item.proposalReference ? '제안 기반' : `노선 ${index + 1}`})</option>)}</select></label>
        <div className="route-management-actions">
          <button className="text-button" type="button" aria-label="노선 추가" title="새 노선을 추가하고 그리기 도구를 엽니다." disabled={!canAddRoute} onClick={onAddRoute}><Plus size={14} aria-hidden="true"/>노선 추가</button>
          <button className="text-button danger route-delete-button" type="button" aria-label="선택한 노선 삭제" title={scenario.routes.length > 1 ? '선택한 노선을 삭제합니다. 실행 취소로 되돌릴 수 있습니다.' : '시나리오에는 노선이 하나 이상 필요합니다.'} disabled={scenario.routes.length <= 1} onClick={onDeleteRoute}><Trash2 size={14} aria-hidden="true"/>노선 삭제</button>
        </div>
        {scenario.routes.length <= 1 && <p className="small-note">노선은 하나 이상 남아 있어야 합니다.</p>}
        {sections && sections.branches.length > 0 && <div className="section-tabs" role="group" aria-label="편집할 구간">
          <button type="button" aria-pressed={!activeBranch} onClick={() => sections.onSelect(null)}>본선</button>
          {sections.branches.map(branch => <button type="button" key={branch.id} aria-pressed={activeBranch?.id === branch.id} aria-label={`분기: ${branch.label}`} title={`분기: ${branch.label}`} onClick={() => sections.onSelect(branch.id)}><GitBranch size={13} aria-hidden="true"/>{branch.label}</button>)}
        </div>}
        {sections && activeBranch && <div className="branch-detail">
          <BranchNameField key={activeBranch.id} name={activeBranch.name} placeholder={route.name} onRename={sections.onRename}/>
          <button className="text-button danger" type="button" onClick={sections.onDelete} title="이 분기와 여기서 갈라진 하위 분기를 함께 지웁니다."><Trash2 size={14} aria-hidden="true"/>분기 삭제</button>
          <p className="small-note">분기의 첫 점은 분기역에 고정됩니다. 분기역을 옮기면 분기가 따라옵니다.</p>
        </div>}
      </section>
      <section className="station-search-section" aria-label="기존 역 검색">
        <div className="section-title station-search-heading"><h3>기존 역 찾기</h3><span className="count-pill">{baseline.stations.length}개</span></div>
        {mode === 'connect' && <p className="small-note">가상 역을 선택한 뒤 검색 결과를 누르면 해당 기존 역에 연결합니다.</p>}
        <label className="station-search"><Search size={15} aria-hidden="true"/><input type="search" value={stationQuery} onChange={event => setStationQuery(event.target.value)} placeholder="역 이름 또는 노선 검색" aria-label="기존 역 이름 또는 노선 검색"/></label>
        {stationQuery.trim() && <StationSearchResults stations={searchResults} lines={baseline.lines} selectedId={selectedExistingStationId} onSelect={onSelectExistingStation}/>}
      </section>
      {/* #89 모바일 '선택' 화면은 inspector-selection 묶음만 보여 준다. 데스크톱은 기존 순서 그대로다. */}
      {existingStation && <section className="selected-card existing-detail inspector-selection" aria-label="선택한 기존 역 정보"><div className="section-title"><h3>{existingStation.name}</h3><span className="count-pill">기존 역</span></div><p className="small-note delete-scope-note">기준망 역은 읽기 전용이며 삭제할 수 없습니다.</p><dl>
          <dt>소속 노선</dt><dd>{lineNames(existingStation, baseline.lines).join(', ') || '소속 노선 미확인'}</dd>
          <dt>위치</dt><dd>{existingStation.coordinate ? '지도 위치 있음' : '좌표 없음(지도 위치 표시 불가)'}</dd>
          <dt>원천</dt><dd>{existingStation.sourceName}</dd>
          {existingStation.nameSourceName && <><dt>역명 출처</dt><dd>{existingStation.nameSourceName}</dd></>}
          {existingStation.nameSourceDate && <><dt>역명 기준일</dt><dd>{existingStation.nameSourceDate}</dd></>}
          <dt>좌표 기준일</dt><dd>{existingStation.sourceDate ?? '원천 날짜 미표기'}</dd>
        </dl></section>}
      <label className="field-label">시나리오 이름<input value={scenario.name} maxLength={100} onChange={event => onChangeScenarioName(event.target.value)}/></label>
      <label className="field-label">노선 이름<input value={route.name} maxLength={100} onChange={event => onChangeRouteName(event.target.value)}/></label>
      <RouteColorField color={color} onChange={onChangeRouteColor} onCommit={onCommitRouteColor}/>
      <MinCurveRadiusField value={route.minCurveRadius} onChange={onChangeMinCurveRadius}/>
      {activeBranch ? <p className="small-note">수요·공사비 검토는 본선 기준입니다. 본선을 고르면 볼 수 있습니다.</p> : <>
        <PlanningReview route={route} scenario={scenario} baseline={baseline} onSuggestStations={onSuggestStations}/>
        <CostReview route={route} selectedSegment={segmentIndex} onApply={onApplyCostStudy}/>
      </>}
      <p className="small-note">선을 클릭해 앵커 추가와 곡선 편집을 선택하세요.</p>
      <div className="section-title"><h3>{activeBranch ? `${activeBranch.label} 정차역` : '정차역'}</h3><span className="count-pill">{route.stations.length}개</span></div>
      <div className="station-list" style={{ '--route-color': color } as CSSProperties}>{route.stations.length ? route.stations.map((station, index) => <button key={station.id} className={selected?.kind === 'station' && selected.index === index ? 'selected' : ''} onClick={() => onSelectStation(index)}><span className="station-number" style={badgeStyle}>{index + 1}</span><span>{station.name}<small>{station.interchangeId ? '가상 환승역' : station.connectsToStationId ? '기존 역 연결됨' : '연결 없음'}{station.along ? '' : ' (선 밖 역)'}</small></span></button>) : <p className="empty-note">역 추가를 눌러 첫 정차역을 배치하세요.</p>}</div>
      {/* 한도(#85): 저장 검증에서 막히기 전에 남은 여유를 보여 준다. */}
      <p className="limit-meter" aria-label="편집 한도">{([['역', routeStations, MAX_ROUTE_STATIONS], ['선형 점', routePoints, MAX_ALIGNMENT_POINTS], ['노선', scenario.routes.length, MAX_SCENARIO_ROUTES]] as const).map(([label, used, max]) => { const meter = limitMeter(used, max); return <span key={label} className={meter.full ? 'full' : meter.warn ? 'warn' : undefined}>{label} {meter.text}</span> })}</p>
      {!selected && !existingStation && <p className="empty-note inspector-selection selection-empty">지도나 정차역 목록에서 역·선형 점·구간을 고르면 여기에 속성이 나타납니다.</p>}
      {selected && <div className="selected-card inspector-selection"><div className="section-title"><h3>{selected.kind === 'station' ? '선택한 역' : selected.kind === 'control' ? '곡선 손잡이' : selected.kind === 'segment' ? `선택 구간 ${selected.index + 1}` : `앵커 ${selected.index + 1}`}</h3>{selected.kind !== 'segment' && <button className="danger-button" onClick={onRemove} aria-keyshortcuts="Delete" title={selected.kind === 'control' ? '해당 곡선을 직선으로 바꿉니다. 노선 전체는 삭제하지 않습니다.' : selected.kind === 'vertex' ? '연결된 곡선·도로 참고 경로에 영향을 줄 수 있습니다. 노선 전체는 삭제하지 않습니다.' : '선택한 역만 삭제합니다. 노선 전체는 삭제하지 않습니다.'} aria-label={selected.kind === 'control' ? '곡선 해제' : selected.kind === 'vertex' ? '선택한 선형 점 삭제' : '선택한 역 삭제'}><Trash2 size={13} aria-hidden="true"/>{selected.kind === 'control' ? '곡선 해제' : selected.kind === 'vertex' ? '선형 점 삭제' : '역 삭제'}</button>}</div>{selected.kind !== 'segment' ? <p className="small-note delete-scope-note">{selected.kind === 'control' ? '선택한 곡선만 직선으로 바꿉니다. 노선 전체를 삭제하지 않습니다.' : selected.kind === 'vertex' ? '선택한 선형 점만 제거합니다. 연결된 곡선이나 도로 참고 경로가 초기화될 수 있으며, 노선 전체는 삭제하지 않습니다.' : '선택한 역만 삭제합니다. 노선 전체는 삭제하지 않습니다.'} Delete 키도 같은 작업을 합니다.</p> : <p className="small-note delete-scope-note">선 구간은 삭제할 수 없습니다. 연속 경로를 유지하려면 선형 점을 선택해 제거하세요. Delete 키를 누르면 안내가 표시됩니다.</p>}{selectedStation && <><label className="field-label">역 이름<input value={selectedStation.name} maxLength={100} onChange={event => onChangeStationName(event.target.value)}/></label>{selectedStation.connectsToStationId && <button className="text-button danger station-disconnect" onClick={onDisconnect}>기존 역 연결 해제</button>}<StationLineStatus interchange={!!selectedStation.interchangeId} onLine={!!selectedStation.along} hasLine={hasLine} onAttach={onAttachStation}/>{sections && selectedStation.along && <div className="branch-start"><button className="text-button" type="button" disabled={!sections.canAdd || sections.pending} aria-describedby={sections.canAdd ? undefined : 'branch-limit-note'} onClick={sections.onStart} title="이 역에서 갈라지는 새 구간을 그립니다."><GitBranch size={13} aria-hidden="true"/>여기서 분기 추가</button>{!sections.canAdd && <p className="small-note" id="branch-limit-note">노선 하나에 분기는 8개까지 둘 수 있습니다.</p>}</div>}<TransferEditor scenario={scenario} station={selectedStation} onLink={activeBranch ? undefined : onLinkVirtual} onUnlink={onUnlinkVirtual} onConnectExisting={onConnectExisting}/>{activeBranch && <p className="small-note">분기 구간의 역은 아직 다른 가상 노선과 환승 연결할 수 없습니다. 기존 역 연결은 됩니다.</p>}</>}{selected.kind === 'vertex' && ((selected.index === 0 && !activeBranch) || selected.index === (route.alignment?.anchors.length ?? route.geometry.coordinates.length) - 1) && <button className="text-button" onClick={onContinueDrawing} disabled={!onContinueDrawing}>이 끝에서 이어 그리기</button>}{segmentIndex !== null && <><button className="text-button insert-anchor" onClick={onInsertAnchor} disabled={!onInsertAnchor}><Plus size={13} aria-hidden="true"/>이 구간 중간에 앵커 추가</button><div className="curve-options" role="group" aria-label={`구간 ${segmentIndex + 1} 선형`}><button aria-pressed={shape === 'straight' && !roadActive} disabled={!onSetCurved && !onSetShape} onClick={() => onSetShape ? onSetShape('straight') : onSetCurved?.(false)}>직선</button><button aria-pressed={curved} disabled={!onSetCurved && !onSetShape} onClick={() => onSetShape ? onSetShape('curve') : onSetCurved?.(true)}>곡선</button><button aria-pressed={shape === 's'} disabled={!onSetShape} onClick={() => onSetShape?.('s')}>S자 곡선</button></div>{segmentRadius && <p className={isBelowMinRadius(segmentRadius.radius, minRadius) ? 'radius-note warn-text' : 'radius-note'} role="status">최소 반경 약 {Math.round(segmentRadius.radius).toLocaleString('ko-KR')}m{isBelowMinRadius(segmentRadius.radius, minRadius) ? ` · 기준 ${minRadius.toLocaleString('ko-KR')}m보다 급합니다` : ` · 기준 ${minRadius.toLocaleString('ko-KR')}m 이상`}</p>}<RoadFollowControl active={roadActive} busy={roadBusy} phase={roadBusy ? roadStatus!.phase : null} onFollow={onFollowRoad} onCancel={onCancelRoad}/><p className="small-note">{roadActive ? '도로 참고 경로를 따르는 구간입니다. 직선이나 곡선을 누르면 해제됩니다.' : shape === 's' ? '두 손잡이를 각각 당겨 S자 모양을 바꾸세요.' : curved ? '손잡이를 당겨 곡선 모양을 바꾸세요.' : `구간 ${segmentIndex + 1}을 곡선으로 바꾸면 중점 손잡이가 나타납니다.`} 측량 선형이나 곡선반경 설계 인증은 아닙니다.</p></>}</div>}
      <div className="section-title warning-heading"><h3>검토 결과</h3><span className="count-pill">{warnings.length}건</span></div>
      <p className="small-note">설계 적합 판정은 아닙니다.</p>
      {canRetryTiles && <button className="text-button retry-tiles" onClick={onRetryTiles}><RefreshCw size={13} aria-hidden="true"/>장애물 자료 다시 불러오기</button>}
      <div className="warning-list">{warningGroups.map(group => <WarningGroupCard key={group.key} group={group} onSelect={onWarningClick}/>)}</div>
      {hasPlanarWarnings && <p className="warning-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="https://download.geofabrik.de/asia/south-korea.html" target="_blank" rel="noreferrer">Geofabrik</a>. 평면 교차는 높이·터널 정보를 반영하지 않은 검토 후보입니다.</p>}
    </div>}
  </aside>
}
