import { useState } from 'react'
import type { Baseline } from '../lib/baseline'
import type { Scenario } from '../types'
import { useRailRouting } from '../lib/useRailRouting'
import { appendJourney } from '../lib/railRouting'
import './GenerateRouteDialog.css'

type Props = { baseline: Baseline; scenario: Scenario; theme: string; apply: (next: Scenario, base: Scenario) => boolean; onClose: () => void }
export default function GenerateRouteDialog({ baseline, scenario, theme, apply, onClose }: Props) {
  const [start, setStart] = useState(''), [end, setEnd] = useState('')
  const routing = useRailRouting({ baseline, scenario, theme, apply: ({ journey, network, base }) => { const next = appendJourney(base, journey, network, baseline); return apply(next, base) } })
  const [applyError, setApplyError] = useState<string | null>(null)
  const selectable = baseline.stations.filter(s => s.coordinate)
  const label = (id: string) => { const s = baseline.stations.find(s => s.id === id); return s ? `${s.name} · ${s.lineIds.map(id => baseline.lines.find(l => l.id === id)?.name ?? id).join(' / ')}` : id }
  const change = (fn: (value: string) => void, value: string) => { routing.cancel(); setApplyError(null); fn(value) }
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal generate-route-dialog" role="dialog" aria-modal="true" aria-label="노선 자동 생성" onMouseDown={e => e.stopPropagation()}>
    <div className="modal-header"><h2>노선 자동 생성</h2><button type="button" aria-label="닫기" onClick={onClose}>닫기</button></div>
    <p>확인된 운행 연결에서 환승 횟수가 가장 적은 참고안을 만듭니다. 같은 열차가 기존선을 이어 달리는 구간은 환승으로 세지 않습니다.</p>
    <label>출발역<select aria-label="출발역" value={start} onChange={e => change(setStart, e.target.value)}><option value="">역 선택</option>{selectable.map(s => <option key={s.id} value={s.id}>{label(s.id)}</option>)}</select></label>
    <label>도착역<select aria-label="도착역" value={end} onChange={e => change(setEnd, e.target.value)}><option value="">역 선택</option>{selectable.map(s => <option key={s.id} value={s.id}>{label(s.id)}</option>)}</select></label>
    <button type="button" disabled={!start || !end || routing.busy} onClick={() => { void routing.search(start, end) }}>최소 환승 경로 찾기</button>
    {routing.busy && <p role="status">운행 경로를 찾고 있습니다. <button type="button" onClick={routing.cancel}>취소</button></p>}
    {(routing.error || applyError) && <p role="alert">{routing.error ?? applyError}</p>}
    {routing.preview && <div className="generated-preview"><p><strong>환승 {routing.preview.journey.transferCount}회</strong> · 선로 {(routing.preview.journey.distanceMetres / 1000).toFixed(1)}km</p><p>운행 연결 지원 역 {routing.preview.network.coverage.supportedStationIds.length}개 · 미지원 역 {routing.preview.network.coverage.unsupportedStationIds.length}개</p><ol>{routing.preview.journey.legs.map((leg, i) => <li key={i}>{leg.kind === 'transfer' ? '역 간 환승' : routing.preview!.network.services.find(s => s.id === routing.preview!.network.patterns.find(p => p.id === leg.patternId)!.serviceId)!.name}</li>)}</ol><p>탑승 구간마다 별도 가상노선을 추가합니다. 도보 환승을 선로로 연결하지 않습니다. 생성 당시의 참고안이며 현재 운행이나 직결 가능성을 인증하지 않습니다.</p><button type="button" onClick={() => { try { if (routing.generate()) onClose() } catch (e) { setApplyError(e instanceof Error ? e.message : '노선을 만들지 못했습니다.') } }}>가상노선에 추가</button></div>}
    <p className="empty-note">자료 범위는 draft입니다. 역명이나 가까운 좌표만으로 환승을 만들지 않습니다. 동일 역에 반복 정차하는 운행은 이번 자료에서 제외합니다. OpenStreetMap contributors · ODbL</p>
  </section></div>
}
