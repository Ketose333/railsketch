import CostReview from './CostReview'
import type { RouteCostStudy } from '../lib/proposalCosts'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, CircleHelp, LoaderCircle, Plus, RefreshCw, Route, Search, Signpost, Trash2, TriangleAlert, X } from 'lucide-react'
import type { Baseline } from '../lib/baseline'
import { searchStations } from '../lib/stationSearch'
import { selectedSegmentIndex } from '../lib/alignment'
import { routeColor } from '../lib/scenario'
import { contrastTextColor } from '../lib/colorContrast'
import { VISUAL_TOKENS } from '../config'
import type { Mode } from './EditorToolbar'
import RailIcon from './RailIcon'
import PlanningReview from './PlanningReview'
import type { RoadStatus } from '../lib/useRoadFollow'
import type { BaselineStation, RailLine, Scenario, ScenarioStation, Warning, Coordinate } from '../types'

export type PointDragTarget = { kind: 'vertex' | 'station' | 'control'; index: number }
export type DragTarget = PointDragTarget | { kind: 'route'; origin: Coordinate }
export type Selected = PointDragTarget | { kind: 'segment'; index: number } | null
type Props = { scenario: Scenario; baseline: Baseline; mode: Mode; selected: Selected; selectedExistingStationId: string | null; warnings: Warning[]; canRetryTiles: boolean; canAddRoute: boolean; onAddRoute: () => void; onDeleteRoute: () => void; onSelectRoute: (id: string) => void; onRetryTiles: () => void; onApplyCostStudy?: (study: RouteCostStudy) => void; onSuggestStations?: (settings: { maxStations: number; minSpacingMetres: number }) => void; onSelectStation: (index: number) => void; onSelectExistingStation: (id: string) => void; onChangeScenarioName: (name: string) => void; onChangeRouteName: (name: string) => void; onChangeRouteColor?: (color: string) => void; onCommitRouteColor?: () => void; onChangeStationName: (name: string) => void; onRemove: () => void; onSetCurved?: (curved: boolean) => void; roadStatus?: RoadStatus; onFollowRoad?: () => void; onCancelRoad?: () => void; onAttachStation?: () => void; onDisconnect: () => void; onWarningClick: (warning: Warning) => void; collapsed: boolean; onToggleCollapsed: () => void }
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
const ROAD_PHASE_LABEL = { index: '도로 색인 확인 중', tiles: '주변 도로 자료 읽는 중', search: '도로 경로 찾는 중' } as const
/** 선택 구간을 주요도로에 맞추는 버튼(#59). 진행 중에는 단계와 취소를, 적용 뒤에는 한계 고지를 보여 준다. */
export function RoadFollowControl({ active, busy, phase, onFollow, onCancel }: { active: boolean; busy: boolean; phase: keyof typeof ROAD_PHASE_LABEL | null; onFollow?: () => void; onCancel?: () => void }) {
  return <div className="road-follow">
    {busy ? <div className="road-progress" role="status"><LoaderCircle className="spin" size={14} aria-hidden="true"/><span>{phase ? ROAD_PHASE_LABEL[phase] : '준비 중'}…</span><button className="text-button" onClick={onCancel} disabled={!onCancel}><X size={13} aria-hidden="true"/>취소</button></div>
      : <button className="road-button" aria-pressed={active} disabled={!onFollow} onClick={onFollow}><Signpost size={14} aria-hidden="true"/>{active ? '도로 다시 따라가기' : '도로 따라가기'}</button>}
    <p className="small-note">두 앵커 사이를 고정 OSM(2026-09-28) 주요도로(primary, secondary, tertiary 및 연결로)를 따라 잇는 참고 형상입니다. 거리 기준이며 일방통행, 폭, 고도, 철도 곡률을 반영하지 않으며 공식 철도 선형이나 설계 적합, 운행 가능 여부를 인증하지 않습니다.</p>
  </div>
}
/** 선택한 가상 역이 선 위에 있는지 알리고, 선 밖 역이면 선에 붙이는 버튼을 준다(#68). 선이 없으면 버튼은 비활성. */
export function StationLineStatus({ onLine, hasLine, onAttach }: { onLine: boolean; hasLine: boolean; onAttach?: () => void }) {
  if (onLine) return <p className="small-note">선 위 역입니다. 선을 고치면 함께 움직이고, 끌면 선을 따라 이동합니다. 앵커와 겹친 역만 옮기려면 Shift를 누르고 끌어 주세요.</p>
  return <div className="station-attach">
    <p className="small-note">선 밖 역입니다. 선을 고쳐도 따라 움직이지 않습니다.</p>
    <button className="text-button" disabled={!hasLine || !onAttach} onClick={onAttach}><Route size={13} aria-hidden="true"/>선에 붙이기</button>
    {!hasLine && <p className="small-note">먼저 노선을 두 점 이상 그려 주세요.</p>}
  </div>
}
/** Preserve reasons, data availability counts, source institutions and 2D limitations. */
export function warningSummary(evidence: string): string {
  return evidence.replace(/, OSM way [^.]+\./, '.').replace(/출처:\s*https?:\/\/\S+/g, '').replace(/검사 범위 WGS84 \[[^\]]+\]\./, '자료의 조사 범위를 벗어났습니다.').replace(/\(예: [^)]*\)/g, '').trim()
}
export function WarningCard({ warning, onSelect }: { warning: Warning; onSelect: (warning: Warning) => void }) {
  // 이전 계산 결과를 전달받아도 이 두 안내의 경로와 오류 원인은 상세에 노출하지 않는다.
  if (warning.id === 'buildings-unavailable' || warning.id.startsWith('building-tiles-') || warning.id === 'underground-unavailable') {
    const message = warning.id === 'underground-unavailable' ? '매설물 위치와 깊이 자료가 없습니다.' : '건물 자료를 읽지 못했습니다.'
    return <div className={`warning ${warning.severity}`}><button className="warning-pick" onClick={() => onSelect(warning)}><span className="warning-icon"><CircleHelp size={14} aria-hidden="true"/></span><span><strong>{message}</strong></span></button></div>
  }
  const summary = warningSummary(warning.evidence)
  return <div className={`warning ${warning.severity}`}><button className="warning-pick" onClick={() => onSelect(warning)}><span className="warning-icon">{warning.severity === 'unknown' ? <CircleHelp size={14} aria-hidden="true"/> : <TriangleAlert size={14} aria-hidden="true"/>}</span><span><strong>{warning.message}</strong><small>{summary}</small></span></button>{summary !== warning.evidence && <details className="technical-details"><summary>검토 근거와 기술 상세</summary><p>{warning.evidence}</p></details>}</div>
}

export default function InspectorPanel({ scenario, baseline, mode, selected, selectedExistingStationId, warnings, canRetryTiles, canAddRoute, onAddRoute, onDeleteRoute, onSelectRoute, onRetryTiles, onApplyCostStudy, onSuggestStations, onSelectStation, onSelectExistingStation, onChangeScenarioName, onChangeRouteName, onChangeRouteColor, onCommitRouteColor, onChangeStationName, onRemove, onSetCurved, roadStatus = null, onFollowRoad, onCancelRoad, onAttachStation, onDisconnect, onWarningClick, collapsed, onToggleCollapsed }: Props) {
  const [showAll, setShowAll] = useState(false)
  const [stationQuery, setStationQuery] = useState('')
  const route = scenario.routes[0]
  const color = routeColor(route)
  const badgeStyle = { backgroundColor: color, color: contrastTextColor(color) }
  const selectedStation: ScenarioStation | null = selected?.kind === 'station' ? route.stations[selected.index] : null
  const existingStation = baseline.stations.find(station => station.id === selectedExistingStationId)
  const searchResults = useMemo(() => searchStations(baseline.stations, baseline.lines, stationQuery), [baseline.stations, baseline.lines, stationQuery])
  const segmentIndex = selectedSegmentIndex(route, selected)
  const curved = segmentIndex !== null && route.alignment?.controls[segmentIndex] != null
  const roadActive = segmentIndex !== null && !!route.alignment?.paths?.[segmentIndex]
  const roadBusy = roadStatus !== null && roadStatus.segment === segmentIndex
  const hasLine = (route.alignment?.anchors.length ?? route.geometry.coordinates.length) > 1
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
          <button className="text-button route-delete-button" type="button" aria-label="선택한 노선 삭제" title={scenario.routes.length > 1 ? '선택한 노선을 삭제합니다. 실행 취소로 되돌릴 수 있습니다.' : '시나리오에는 노선이 하나 이상 필요합니다.'} disabled={scenario.routes.length <= 1} onClick={onDeleteRoute}><Trash2 size={14} aria-hidden="true"/>노선 삭제</button>
        </div>
        {scenario.routes.length <= 1 && <p className="small-note">노선은 하나 이상 남아 있어야 합니다.</p>}
      </section>
      <section className="station-search-section" aria-label="기존 역 검색">
        <div className="section-title station-search-heading"><h3>기존 역 찾기</h3><span className="count-pill">{baseline.stations.length}개</span></div>
        {mode === 'connect' && <p className="small-note">가상 역을 선택한 뒤 검색 결과를 누르면 해당 기존 역에 연결합니다.</p>}
        <label className="station-search"><Search size={15} aria-hidden="true"/><input type="search" value={stationQuery} onChange={event => setStationQuery(event.target.value)} placeholder="역 이름 또는 노선 검색" aria-label="기존 역 이름 또는 노선 검색"/></label>
        {stationQuery.trim() && <StationSearchResults stations={searchResults} lines={baseline.lines} selectedId={selectedExistingStationId} onSelect={onSelectExistingStation}/>}
        {existingStation && <section className="selected-card existing-detail" aria-label="선택한 기존 역 정보"><div className="section-title"><h3>{existingStation.name}</h3><span className="count-pill">기존 역</span></div><p className="small-note delete-scope-note">기준망 역은 읽기 전용이며 삭제할 수 없습니다.</p><dl>
          <dt>소속 노선</dt><dd>{lineNames(existingStation, baseline.lines).join(', ') || '소속 노선 미확인'}</dd>
          <dt>위치</dt><dd>{existingStation.coordinate ? '지도 위치 있음' : '좌표 없음(지도 위치 표시 불가)'}</dd>
          <dt>원천</dt><dd>{existingStation.sourceName}</dd>
          {existingStation.nameSourceName && <><dt>역명 출처</dt><dd>{existingStation.nameSourceName}</dd></>}
          {existingStation.nameSourceDate && <><dt>역명 기준일</dt><dd>{existingStation.nameSourceDate}</dd></>}
          <dt>좌표 기준일</dt><dd>{existingStation.sourceDate ?? '원천 날짜 미표기'}</dd>
        </dl></section>}
      </section>
      <label className="field-label">시나리오 이름<input value={scenario.name} maxLength={100} onChange={event => onChangeScenarioName(event.target.value)}/></label>
      <label className="field-label">노선 이름<input value={route.name} maxLength={100} onChange={event => onChangeRouteName(event.target.value)}/></label>
      <RouteColorField color={color} onChange={onChangeRouteColor} onCommit={onCommitRouteColor}/>
      <PlanningReview route={route} scenario={scenario} baseline={baseline} onSuggestStations={onSuggestStations}/>
      <CostReview route={route} selectedSegment={segmentIndex} onApply={onApplyCostStudy}/>
      <p className="small-note">선을 클릭해 구간을 선택한 뒤 직선과 곡선을 바꿀 수 있습니다.</p>
      <div className="section-title"><h3>정차역</h3><span className="count-pill">{route.stations.length}개</span></div>
      <div className="station-list" style={{ '--route-color': color } as CSSProperties}>{route.stations.length ? route.stations.map((station, index) => <button key={station.id} className={selected?.kind === 'station' && selected.index === index ? 'selected' : ''} onClick={() => onSelectStation(index)}><span className="station-number" style={badgeStyle}>{index + 1}</span><span>{station.name}<small>{station.connectsToStationId ? '기존 역 연결됨' : '연결 없음'}{station.along ? '' : ' (선 밖 역)'}</small></span></button>) : <p className="empty-note">역 추가를 눌러 첫 정차역을 배치하세요.</p>}</div>
      {selected && <div className="selected-card"><div className="section-title"><h3>{selected.kind === 'station' ? '선택한 역' : selected.kind === 'control' ? '곡선 중점' : selected.kind === 'segment' ? `선택 구간 ${selected.index + 1}` : `선형 점 ${selected.index + 1}`}</h3>{selected.kind !== 'segment' && <button className="danger-button" onClick={onRemove} aria-keyshortcuts="Delete" title={selected.kind === 'control' ? '해당 곡선을 직선으로 바꿉니다. 노선 전체는 삭제하지 않습니다.' : selected.kind === 'vertex' ? '연결된 곡선·도로 참고 경로에 영향을 줄 수 있습니다. 노선 전체는 삭제하지 않습니다.' : '선택한 역만 삭제합니다. 노선 전체는 삭제하지 않습니다.'} aria-label={selected.kind === 'control' ? '곡선 해제' : selected.kind === 'vertex' ? '선택한 선형 점 삭제' : '선택한 역 삭제'}><Trash2 size={13} aria-hidden="true"/>{selected.kind === 'control' ? '곡선 해제' : selected.kind === 'vertex' ? '선형 점 삭제' : '역 삭제'}</button>}</div>{selected.kind !== 'segment' ? <p className="small-note delete-scope-note">{selected.kind === 'control' ? '선택한 곡선만 직선으로 바꿉니다. 노선 전체를 삭제하지 않습니다.' : selected.kind === 'vertex' ? '선택한 선형 점만 제거합니다. 연결된 곡선이나 도로 참고 경로가 초기화될 수 있으며, 노선 전체는 삭제하지 않습니다.' : '선택한 역만 삭제합니다. 노선 전체는 삭제하지 않습니다.'} Delete 키도 같은 작업을 합니다.</p> : <p className="small-note delete-scope-note">선 구간은 삭제할 수 없습니다. 연속 경로를 유지하려면 선형 점을 선택해 제거하세요. Delete 키를 누르면 안내가 표시됩니다.</p>}{selectedStation && <><label className="field-label">역 이름<input value={selectedStation.name} maxLength={100} onChange={event => onChangeStationName(event.target.value)}/></label>{selectedStation.connectsToStationId && <button className="text-button" onClick={onDisconnect}>기존 역 연결 해제</button>}<StationLineStatus onLine={!!selectedStation.along} hasLine={hasLine} onAttach={onAttachStation}/></>}{segmentIndex !== null && <><div className="curve-options" role="group" aria-label={`구간 ${segmentIndex + 1} 선형`}><button aria-pressed={!curved && !roadActive} disabled={!onSetCurved} onClick={() => onSetCurved?.(false)}>직선</button><button aria-pressed={curved} disabled={!onSetCurved} onClick={() => onSetCurved?.(true)}>곡선</button></div><RoadFollowControl active={roadActive} busy={roadBusy} phase={roadBusy ? roadStatus!.phase : null} onFollow={onFollowRoad} onCancel={onCancelRoad}/><p className="small-note">{roadActive ? '도로 참고 경로를 따르는 구간입니다. 직선이나 곡선을 누르면 해제됩니다.' : curved ? '곡선 중점 손잡이를 당겨 모양을 바꾸세요.' : `구간 ${segmentIndex + 1}을 곡선으로 바꾸면 중점 손잡이가 나타납니다.`} 측량 선형이나 곡선반경 설계 인증은 아닙니다.</p></>}</div>}
      <div className="section-title warning-heading"><h3>검토 결과</h3><span className="count-pill">{warnings.length}건</span></div>
      <p className="small-note">현재 경고는 2차원 검토 후보입니다. 설계 적합 판정이 아닙니다.</p>
      {canRetryTiles && <button className="text-button retry-tiles" onClick={onRetryTiles}><RefreshCw size={13} aria-hidden="true"/>장애물 자료 다시 불러오기</button>}
      <div className="warning-list">{(showAll ? warnings : warnings.slice(0, 15)).map(warning => <WarningCard key={warning.id} warning={warning} onSelect={onWarningClick}/>)}{warnings.length > 15 && <button className="show-more" onClick={() => setShowAll(value => !value)}>{showAll ? '검토 결과 접기' : `나머지 ${warnings.length - 15}건 보기`}</button>}</div>
    </div>}
  </aside>
}
