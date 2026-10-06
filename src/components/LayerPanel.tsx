import { LINE_COLORS, lineColor, STATUS, UNASSIGNED_TRACK_COLOR, VISUAL_TOKENS, VIRTUAL_LINE_COLOR } from '../config'
import { useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Eye, Layers, Locate, Search, X } from 'lucide-react'
import { groupLines, MODE_LABEL } from '../lib/lineList'
import { lineDisplayName } from '../lib/lineDisplayName'
import { contrastTextColor } from '../lib/colorContrast'
import RailIcon from './RailIcon'
import type { Baseline } from '../lib/baseline'
import type { NetworkStatus, RailLine } from '../types'

type Props = { baseline: Baseline; visible: Record<NetworkStatus, boolean>; toggle: (status: NetworkStatus) => void; selectedLineId: string | null; selectLine: (id: string | null) => void; collapsed: boolean; onToggleCollapsed: () => void; virtualLineColor?: string; soloLineId?: string | null; setSoloLine?: (id: string | null) => void }

export function LineChip({ line }: { line: Pick<RailLine, 'id' | 'status' | 'name'> }) {
  const official = LINE_COLORS[line.id]
  const color = lineColor(line)
  const badge = official?.badge ?? /(\d+)\s*호선/.exec(line.name)?.[1]
  const dashed = line.status === 'operating' ? '' : ' dashed'
  const coloredStyle = { backgroundColor: line.status === 'operating' ? color : 'transparent', borderColor: color }
  if (badge) return <span className={`line-chip badge${dashed}`} style={{ ...coloredStyle, color: line.status === 'operating' ? contrastTextColor(color) : 'var(--text)' }} title={official?.inferred ? '공식색 준용(추정)' : undefined} aria-hidden="true">{badge}</span>
  if (official?.inferred) return <span className={`line-chip inferred${dashed}`} style={coloredStyle} title="공식색 준용(추정)" aria-hidden="true"/>
  if (official) return <span className={`line-chip official${dashed}`} style={coloredStyle} aria-hidden="true"/>
  return <span className={line.status === 'operating' ? 'line-chip neutral' : 'line-chip neutral dashed'} style={{ borderColor: color }} title="공식 노선색 미확인(중립색)" aria-hidden="true"/>
}

const STATUS_LABEL = Object.fromEntries(STATUS.map(item => [item.key, item.label])) as Record<NetworkStatus, string>

/** 노선별 역 수(좌표 유무와 무관하게 소속 역을 센다). */
export function stationCounts(baseline: Pick<Baseline, 'stations'>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const station of baseline.stations) for (const id of new Set(station.lineIds)) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

const EMPHASIS_BLOCKED_NOTE = '다른 노선만 보는 중에는 강조할 수 없습니다. 전체 보기로 돌아가세요.'

type DetailProps = { line: RailLine; stations: number; mappedStations: boolean; active: boolean; solo: boolean; otherSolo?: boolean; selectLine: (id: string | null) => void; setSoloLine?: (id: string | null) => void }

/**
 * 펼친 노선 상세(#67): 상태·유형·역 수 한 줄과 '강조'·'이 노선만 보기' 두 동작, 위치 자료 안내 문구만 보인다.
 * 원천 기관·노선색 출처·원장 메모는 이 화면에 두지 않는다.
 */
export function LineDetail({ line, stations, mappedStations, active, solo, otherSolo = false, selectLine, setSoloLine }: DetailProps) {
  const mapped = !!line.trackSegmentIds?.length
  const locatable = mapped || !!line.geometry
  const soloable = locatable || mappedStations
  // 다른 노선이 단독 보기 중이면 지도는 단독 노선만 강조하므로(emphasizedLineId) 이 버튼은 눌러도 변화가 없다. 숨기면 레이아웃이 흔들려 aria-disabled 와 보이는 안내 문구(aria-describedby, title)로 둔다. disabled 는 키보드 포커스를 막는다(이미 강조된 경우의 해제는 허용).
  const emphasisBlocked = otherSolo && !active
  const emphasisNoteId = `emphasis-note-${line.id}`
  return <div className="line-info">
    <p className="line-summary">{STATUS_LABEL[line.status]}, {MODE_LABEL[line.mode]}, 역 {stations}개</p>
    {(locatable || (soloable && setSoloLine)) && <div className="line-actions">
      {locatable && <button className={active ? 'line-action active' : 'line-action'} aria-pressed={active} aria-disabled={emphasisBlocked ? 'true' : undefined} aria-describedby={emphasisBlocked ? `${emphasisNoteId}` : undefined} title={emphasisBlocked ? EMPHASIS_BLOCKED_NOTE : undefined} onClick={() => { if (!emphasisBlocked) selectLine(active ? null : line.id) }}><Locate size={13} aria-hidden="true"/>{active ? '강조 해제' : '강조'}</button>}
      {soloable && setSoloLine && <button className={solo ? 'line-action active' : 'line-action'} aria-pressed={solo} onClick={() => setSoloLine(solo ? null : line.id)}><Eye size={13} aria-hidden="true"/>{solo ? '전체 보기' : '이 노선만 보기'}</button>}
    </div>}
    {emphasisBlocked && <p id={emphasisNoteId} className="line-empty-note">{EMPHASIS_BLOCKED_NOTE}</p>}
    {!soloable && <p className="line-empty-note">지도에 표시할 위치 자료가 없습니다.</p>}
    {solo && !mapped && <p className="line-empty-note">{line.geometry ? '선로 매핑이 없어 개략 선형과 역만 표시합니다.' : '선로 매핑이 없어 역만 표시합니다.'}</p>}
  </div>
}

export default function LayerPanel({ baseline, visible, toggle, selectedLineId, selectLine, collapsed, onToggleCollapsed, virtualLineColor = VIRTUAL_LINE_COLOR, soloLineId = null, setSoloLine }: Props) {
  const [query, setQuery] = useState('')
  const counts = useMemo(() => stationCounts(baseline), [baseline])
  const listedLines = useMemo(() => baseline.lines.filter(line => (counts.get(line.id) ?? 0) > 0), [baseline.lines, counts])
  const located = useMemo(() => stationCounts({ stations: baseline.stations.filter(station => station.coordinate) }), [baseline])
  const [closed, setClosed] = useState<Partial<Record<NetworkStatus, boolean>>>({})
  const groups = useMemo(() => groupLines(listedLines, query), [listedLines, query])
  const searching = query.trim() !== ''
  const matches = groups.reduce((sum, group) => sum + group.lines.length, 0)
  return <aside className={collapsed ? 'panel left-panel collapsed' : 'panel left-panel'} aria-label="기준망 레이어">
    <div className="panel-heading">
      <RailIcon className="heading-tile" icon={Layers} color={VISUAL_TOKENS.baselineLayer}/>
      <div><p className="eyebrow">실제 철도망</p><h2>기준망 레이어</h2></div>
      <button className="icon-button collapse-button" onClick={onToggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? '기준망 레이어 펼치기' : '기준망 레이어 접기'} title={collapsed ? '펼치기' : '접기'}><ChevronDown size={16} aria-hidden="true"/></button>
    </div>
    {!collapsed && <div className="panel-body">
      {baseline.coverage?.regionId === 'south-korea' && <p className="coverage-note">대한민국 전국 (자료 조사 중)</p>}
      {(baseline.coverage?.completeness === 'reviewed' || baseline.error) && <div className="coverage-note">{baseline.coverage?.completeness === 'reviewed' && `자료 기준 ${baseline.coverage.asOf}`}{baseline.error && <span className="load-error">일부 자료를 읽지 못했습니다: {baseline.error}</span>}</div>}
      {listedLines.length > 8 && <div className="line-search"><Search size={14} aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="노선 검색 (이름, 유형)" aria-label="노선 검색"/>{searching && <button className="icon-button" onClick={() => setQuery('')} aria-label="검색어 지우기" title="지우기"><X size={14} aria-hidden="true"/></button>}</div>}
      {searching && <p className="search-summary" role="status">{matches ? `검색 결과 ${matches}개` : '검색 결과가 없습니다.'}</p>}
      <div className="layer-list">{groups.map(group => {
        if (!group.total || (searching && !group.lines.length)) return null
        const open = visible[group.status] && (searching || !closed[group.status])
        return <div className={visible[group.status] ? 'layer-item' : 'layer-item off'} key={group.status}>
          <div className="layer-head">
            <label className="layer-toggle"><input type="checkbox" className="switch" checked={visible[group.status]} onChange={() => toggle(group.status)}/><span className={group.status === 'operating' ? 'status-glyph' : 'status-glyph dashed'} aria-hidden="true"/><strong>{group.label}</strong><em>{searching ? `${group.lines.length}/${group.total}` : group.total}</em></label>
            <button className="icon-button group-fold" onClick={() => setClosed(prev => ({ ...prev, [group.status]: !prev[group.status] }))} disabled={!visible[group.status] || searching} aria-expanded={open} aria-label={`${group.label} 노선 ${open ? '접기' : '펼치기'}`} title={open ? '접기' : '펼치기'}>{open ? <ChevronDown size={15} aria-hidden="true"/> : <ChevronRight size={15} aria-hidden="true"/>}</button>
          </div>
          {open && <div className="layer-detail">{group.lines.length ? group.lines.map((line, position) => {
            const active = selectedLineId === line.id
            return <div key={line.id}>
              {(position === 0 || group.lines[position - 1].mode !== line.mode) && <p className="mode-heading">{MODE_LABEL[line.mode]}</p>}
              <details className={active ? 'line-row active-line' : 'line-row'} style={active ? { ['--line-color' as string]: lineColor(line) } : undefined}>
                <summary><LineChip line={line}/><span className="line-name" title={line.name}>{lineDisplayName(line)}</span>{soloLineId === line.id && <span className="line-solo-tag">단독</span>}</summary>
                <LineDetail line={line} stations={counts.get(line.id) ?? 0} mappedStations={(located.get(line.id) ?? 0) > 0} active={active} solo={soloLineId === line.id} otherSolo={!!soloLineId && soloLineId !== line.id} selectLine={selectLine} setSoloLine={setSoloLine}/>
              </details>
            </div>
          }) : <span className="layer-empty">{baseline.coverage?.completeness === 'reviewed' ? '확인된 노선 없음' : '조사 진행 중, 아직 등록된 노선 없음'}</span>}</div>}
        </div>
      })}</div>
      <div className="left-footer">
        <p><span className="legend-swatch" style={{ backgroundColor: virtualLineColor }}/>사용자가 그린 가상 노선</p>
        <p><span className="legend-swatch" style={{ backgroundColor: UNASSIGNED_TRACK_COLOR }}/>{baseline.error?.includes('track-segments.json') ? '실제 선로 자료를 확인할 수 없습니다' : !baseline.coverage && !baseline.error ? '실제 선로 불러오는 중' : `실제 선로 ${baseline.tracks.length.toLocaleString('ko-KR')}구간 · 노선 정보가 없으면 회색으로 표시`}</p>
        <p>역 원천 좌표가 소속 선로에서 325m 이내면 지도 표시점만 선로에 맞춥니다. 원천 좌표는 보존합니다.</p>
        <p>선로 색은 해당 선로를 쓰는 노선색이며, 선이 겹쳐도 환승으로 자동 연결되지 않습니다.</p>
        <p className="data-attribution">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> · <a href="https://download.geofabrik.de/asia/south-korea.html" target="_blank" rel="noreferrer">Geofabrik</a></p>
      </div>
    </div>}
  </aside>
}
