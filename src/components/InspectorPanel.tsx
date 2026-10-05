import CostReview from './CostReview'
import type { RouteCostStudy } from '../lib/proposalCosts'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Baseline } from '../lib/baseline'
import { contrastTextColor } from '../lib/colorContrast'
import { VISUAL_TOKENS } from '../config'
import type { Mode } from './EditorToolbar'
import RailIcon from './RailIcon'
import PlanningReview from './PlanningReview'
import type { RoadStatus } from '../lib/useRoadFollow'
import type { BaselineStation, RailLine, Scenario, ScenarioStation, Warning, Coordinate } from '../types'

export type DragTarget = PointDragTarget | { kind: 'route'; origin: Coordinate }
export type Selected = PointDragTarget | { kind: 'segment'; index: number } | null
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
/** 선택 구간을 주요도로에 맞추는 버튼. 진행 중에는 단계와 취소를, 적용 뒤에는 한계 고지를 보여 준다. */
export function RoadFollowControl({ active, busy, phase, onFollow, onCancel }: { active: boolean; busy: boolean; phase: keyof typeof ROAD_PHASE_LABEL | null; onFollow?: () => void; onCancel?: () => void }) {
  return <div className="road-follow">
    {busy ? <div className="road-progress" role="status"><LoaderCircle className="spin" size={14} aria-hidden="true"/><span>{phase ? ROAD_PHASE_LABEL[phase] : '준비 중'}…</span><button className="text-button" onClick={onCancel} disabled={!onCancel}><X size={13} aria-hidden="true"/>취소</button></div>
  </div>
}
/** 선택한 가상 역이 선 위에 있는지 알리고, 선 밖 역이면 선에 붙이는 버튼을 준다. 선이 없으면 버튼은 비활성. */
  return <div className="station-attach">
    <p className="small-note">선 밖 역입니다. 선을 고쳐도 따라 움직이지 않습니다.</p>
    <button className="text-button" disabled={!hasLine || !onAttach} onClick={onAttach}><Route size={13} aria-hidden="true"/>선에 붙이기</button>
    {!hasLine && <p className="small-note">먼저 노선을 두 점 이상 그려 주세요.</p>}
  </div>
}
export function warningSummary(evidence: string): string {
}
export function WarningCard({ warning, onSelect }: { warning: Warning; onSelect: (warning: Warning) => void }) {
  // 이전 계산 결과를 전달받아도 이 두 안내의 경로와 오류 원인은 상세에 노출하지 않는다.
  if (warning.id === 'buildings-unavailable' || warning.id.startsWith('building-tiles-') || warning.id === 'underground-unavailable') {
    const message = warning.id === 'underground-unavailable' ? '매설물 위치와 깊이 자료가 없습니다.' : '건물 자료를 읽지 못했습니다.'
    return <div className={`warning ${warning.severity}`}><button className="warning-pick" onClick={() => onSelect(warning)}><span className="warning-icon"><CircleHelp size={14} aria-hidden="true"/></span><span><strong>{message}</strong></span></button></div>
  }
  const summary = warningSummary(warning.evidence)
}

  const [stationQuery, setStationQuery] = useState('')
  const route = scenario.routes[0]
  const color = routeColor(route)
  const badgeStyle = { backgroundColor: color, color: contrastTextColor(color) }
  const selectedStation: ScenarioStation | null = selected?.kind === 'station' ? route.stations[selected.index] : null
  const existingStation = baseline.stations.find(station => station.id === selectedExistingStationId)
  const searchResults = useMemo(() => searchStations(baseline.stations, baseline.lines, stationQuery), [baseline.stations, baseline.lines, stationQuery])
  const segmentIndex = selectedSegmentIndex(route, selected)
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
      <section className="station-search-section" aria-label="기존 역 검색">
        <div className="section-title station-search-heading"><h3>기존 역 찾기</h3><span className="count-pill">{baseline.stations.length}개</span></div>
        {mode === 'connect' && <p className="small-note">가상 역을 선택한 뒤 검색 결과를 누르면 해당 기존 역에 연결합니다.</p>}
        <label className="station-search"><Search size={15} aria-hidden="true"/><input type="search" value={stationQuery} onChange={event => setStationQuery(event.target.value)} placeholder="역 이름 또는 노선 검색" aria-label="기존 역 이름 또는 노선 검색"/></label>
        {stationQuery.trim() && <StationSearchResults stations={searchResults} lines={baseline.lines} selectedId={selectedExistingStationId} onSelect={onSelectExistingStation}/>}
          <dt>소속 노선</dt><dd>{lineNames(existingStation, baseline.lines).join(', ') || '소속 노선 미확인'}</dd>
          <dt>위치</dt><dd>{existingStation.coordinate ? '지도 위치 있음' : '좌표 없음(지도 위치 표시 불가)'}</dd>
          <dt>원천</dt><dd>{existingStation.sourceName}</dd>
          {existingStation.nameSourceName && <><dt>역명 출처</dt><dd>{existingStation.nameSourceName}</dd></>}
        </dl></section>}
      <label className="field-label">시나리오 이름<input value={scenario.name} maxLength={100} onChange={event => onChangeScenarioName(event.target.value)}/></label>
      <label className="field-label">노선 이름<input value={route.name} maxLength={100} onChange={event => onChangeRouteName(event.target.value)}/></label>
      <RouteColorField color={color} onChange={onChangeRouteColor} onCommit={onCommitRouteColor}/>
        <PlanningReview route={route} scenario={scenario} baseline={baseline} onSuggestStations={onSuggestStations}/>
        <CostReview route={route} selectedSegment={segmentIndex} onApply={onApplyCostStudy}/>
      <div className="section-title warning-heading"><h3>검토 결과</h3><span className="count-pill">{warnings.length}건</span></div>
      {canRetryTiles && <button className="text-button retry-tiles" onClick={onRetryTiles}><RefreshCw size={13} aria-hidden="true"/>장애물 자료 다시 불러오기</button>}
    </div>}
  </aside>
}
