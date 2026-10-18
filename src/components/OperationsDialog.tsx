import { useMemo, useState, type ChangeEvent } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import type { Scenario, ScenarioRoute } from '../types'
import Modal from './Modal'
import './OperationsDialog.css'

type Props = { scenario: Scenario; onApply: (study: OperationsStudy) => void; onClose: () => void }
type Stop = { routeId: string; stationId: string }
type EvidenceDraft = { sourceName: string; sourceUrl: string; baseYear: string; note: string }
type ConditionsDraft = { serviceDate: string; periodStart: string; periodEnd: string; access: string; egress: string; transfer: string; evidence: EvidenceDraft }
const evidenceDraft = (value?: Evidence): EvidenceDraft => ({ sourceName: value?.sourceName ?? '', sourceUrl: value?.sourceUrl ?? '', baseYear: value ? String(value.baseYear) : '', note: value?.note ?? '' })
const clock = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`
const decimal = (value: number | null, digits = 1) => value === null ? '—' : value.toLocaleString('ko-KR', { maximumFractionDigits: digits })
function conditionsDraft(value?: StudyConditions): ConditionsDraft {
  return { serviceDate: value?.serviceDate ?? '', periodStart: value ? clock(value.periodStartMinutes) : '', periodEnd: value ? clock(value.periodEndMinutes) : '', access: value ? String(value.accessMinutes) : '', egress: value ? String(value.egressMinutes) : '', transfer: value ? String(value.transferWalkMinutes) : '', evidence: evidenceDraft(value?.evidence) }
}
function profileDraft(route: ScenarioRoute, profile?: OperationProfile): ProfileDraft {
  const basis = structuredClone(profile?.basis ?? routeBasis(route))
}
function numberInput(value: string, label: string) {
  if (!value.trim()) throw Error(`${label} 값을 입력해 주세요.`)
  const result = Number(value)
  if (!Number.isFinite(result)) throw Error(`${label}에 유효한 숫자를 입력해 주세요.`)
  return result
}
function timeInput(value: string, label: string) {
  if (!/^\d{1,2}:[0-5]\d$/.test(value.trim())) throw Error(`${label}을 HH:MM으로 입력해 주세요. 24시 이후는 25:00처럼 입력합니다.`)
  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}
function parseEvidence(value: EvidenceDraft): Evidence { return { sourceName: value.sourceName, sourceUrl: value.sourceUrl.trim() || null, baseYear: numberInput(value.baseYear, '근거 기준연도'), note: value.note } }
function hasProfileInput(draft: ProfileDraft) { return [draft.headway, draft.dwell, draft.turnStart, draft.turnEnd, draft.capacity, draft.serviceStart, draft.serviceEnd, draft.evidence.sourceName, draft.evidence.sourceUrl, draft.evidence.baseYear, draft.evidence.note, ...draft.segments.flatMap(s => [s.forward, s.reverse])].some(v => v.trim()) }
function parseProfile(route: ScenarioRoute, draft: ProfileDraft): OperationProfile {
  if (profileIsStale({ routeId: route.id, basis: draft.basis } as OperationProfile, route)) throw Error(`${route.name}: 현재 노선으로 재검토해 주세요.`)
}

type Analysis = ReturnType<typeof analyzeOperations>
type Comparison = { label: string; result: Analysis; capturedAt: string | null; snapshot: OperationsStudy['snapshots'][number] | null }
function comparisons(scenario: Scenario, study: OperationsStudy, origin: Stop | null, destination: Stop | null): Comparison[] {
  const roleOrder = (label: string) => label === '기준안' ? 0 : label === '대안 A' ? 1 : 2
  const snapshots = [...study.snapshots].sort((a, b) => roleOrder(a.label) - roleOrder(b.label))
  return [...snapshots.map(snapshot => ({ label: snapshot.label, capturedAt: snapshot.capturedAt, snapshot, result: snapshot.dataVersion === scenario.dataVersion ? analyzeSnapshot(snapshot, study.conditions, origin, destination) : { issues: ['기준망 자료 버전이 달라 비교할 수 없습니다.'], routes: [], journey: null } })), { label: '현재안 B', capturedAt: null, snapshot: null, result: analyzeOperations(scenario.routes, study, origin, destination) }]
}
function stationName(scenario: Scenario, comparison: Comparison, routeId: string, stationId: string) {
  const snapshot = comparison.snapshot
  return (snapshot ? snapshot.profiles.find(p => p.routeId === routeId)?.basis.stations : scenario.routes.find(r => r.id === routeId)?.stations)?.find(s => s.id === stationId)?.name ?? stationId
}
/** CSV 전체 셀을 인용하며 사용자 입력의 스프레드시트 수식 실행을 방지한다. */
function csvCell(value: unknown) {
  let text = value == null ? '' : String(value)
  if (/^[\s]*[=+\-@\t\r\n]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}
export function operationsCsv(scenario: Scenario, study: OperationsStudy, origin: Stop | null, destination: Stop | null): string {
  const rows: unknown[][] = [['RailSketch 운행·대안 비교', '운행 가정 기반·수요/B/C 미산출'], ['방법', methodology], ['시나리오', scenario.id, scenario.name], ['기준망 자료 버전', scenario.dataVersion]]
  const c = study.conditions
  rows.push(['평가일', c.serviceDate], ['평가구간', clock(c.periodStartMinutes), clock(c.periodEndMinutes), '종료시각 제외'], ['공통 접근/이탈/환승 보행 (분)', c.accessMinutes, c.egressMinutes, c.transferWalkMinutes], ['공통 근거', c.evidence.sourceName, c.evidence.baseYear, c.evidence.sourceUrl, c.evidence.note], ['출발', origin?.routeId, origin?.stationId], ['도착', destination?.routeId, destination?.stationId])
  for (const col of comparisons(scenario, study, origin, destination)) {
    const snapshot = col.snapshot
    const j = col.result.journey
    rows.push(['통행 (분)', '합계', '접근', '대기', '차내', '환승 보행', '이탈', '환승 횟수'], j ? ['통행 (분)', j.totalMinutes, j.accessMinutes, j.waitMinutes, j.inVehicleMinutes, j.transferMinutes, j.egressMinutes, j.transfers] : ['통행 (분)', '계산 불가'])
    for (const p of snapshot?.profiles ?? study.profiles) {
    }
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

function EvidenceFields({ value, prefix, onChange }: { value: EvidenceDraft; prefix: string; onChange: (next: EvidenceDraft) => void }) {
  return <div className="operations-grid operations-evidence">
    <label className="operations-wide">근거 또는 사용자 가정<input aria-label={`${prefix} 근거`} maxLength={500} value={value.sourceName} onChange={e => onChange({ ...value, sourceName: e.target.value })}/></label>
    <label>기준연도<input aria-label={`${prefix} 기준연도`} type="number" min="1900" max="2200" value={value.baseYear} onChange={e => onChange({ ...value, baseYear: e.target.value })}/></label>
    <label>출처 URL (선택)<input aria-label={`${prefix} 출처 URL`} type="url" maxLength={2000} value={value.sourceUrl} onChange={e => onChange({ ...value, sourceUrl: e.target.value })}/></label>
    <label className="operations-wide">적용 범위·제외 조건 (선택)<textarea aria-label={`${prefix} 메모`} maxLength={2000} rows={2} value={value.note} onChange={e => onChange({ ...value, note: e.target.value })}/></label>
  </div>
}
function NumberField({ label, value, onChange, min = 0, step = 'any' }: { label: string; value: string; onChange: (value: string) => void; min?: number; step?: string }) { return <label>{label}<input type="number" aria-label={label} min={min} step={step} value={value} onChange={e => onChange(e.target.value)}/></label> }
function ClockField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label>{label}<input aria-label={label} inputMode="numeric" placeholder="HH:MM" maxLength={5} value={value} onChange={e => onChange(e.target.value)}/></label> }

export default function OperationsDialog({ scenario, onApply, onClose }: Props) {
  const [applied, setApplied] = useState<OperationsStudy | null>(() => scenario.operationalStudy ? structuredClone(scenario.operationalStudy) : null)
  const [common, setCommon] = useState(() => conditionsDraft(scenario.operationalStudy?.conditions))
  const [routeId, setRouteId] = useState(scenario.routes[0]?.id ?? '')
  const [dirty, setDirty] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const stale = !!route && !!draft && profileIsStale({ routeId, basis: draft.basis } as OperationProfile, route)
  const results = useMemo(() => applied && !dirty ? comparisons(scenario, applied, origin, destination) : [], [scenario, applied, dirty, origin, destination])
  const changed = () => { setDirty(true); setError(''); setNotice('') }
  const changeCommon = (next: ConditionsDraft) => { setCommon(next); changed() }
  const persist = (study: OperationsStudy) => {
    const checked = parseOperationsStudy(study)
    parseScenario({ ...scenario, operationalStudy: checked })
    onApply(checked); setApplied(checked); setDirty(false); setError('')
    return checked
  }
  const apply = () => {
    try {
      const conditions: StudyConditions = { serviceDate: common.serviceDate, periodStartMinutes: timeInput(common.periodStart, '평가 시작'), periodEndMinutes: timeInput(common.periodEnd, '평가 종료'), accessMinutes: numberInput(common.access, '접근 시간'), egressMinutes: numberInput(common.egress, '이탈 시간'), transferWalkMinutes: numberInput(common.transfer, '환승 보행'), evidence: parseEvidence(common.evidence) }
    } catch (e) { setError(e instanceof Error ? e.message : '운행 가정 입력을 확인해 주세요.') }
  }
  const capture = (label: string) => {
    if (!applied || dirty) return
    try { const snapshot = snapshotOperations(scenario, applied, label); persist({ ...applied, snapshots: [...applied.snapshots, snapshot] }); setNotice(`${label}을 고정했습니다.`) } catch (e) { setError(e instanceof Error ? e.message : '운행 가정을 모두 확인해 주세요.') }
  }
  const removeSnapshot = (index: number) => {
    if (!applied || dirty) return
    try { persist({ ...applied, snapshots: applied.snapshots.filter((_, i) => i !== index) }); setNotice('고정한 대안을 삭제했습니다.') } catch (e) { setError(e instanceof Error ? e.message : '대안을 삭제하지 못했습니다.') }
  }
  const exportCsv = () => {
    if (!applied || dirty) return
    let url: string | null = null
    try {
      url = URL.createObjectURL(new Blob([operationsCsv(scenario, applied, origin, destination)], { type: 'text/csv;charset=utf-8' }))
      const link = document.createElement('a')
      link.href = url; link.download = 'railsketch-operations.csv'; link.click()
      setError(''); setNotice('비교 CSV 파일을 만들었습니다.')
    } catch (e) {
      setError(e instanceof Error ? e.message : '비교 CSV를 만들지 못했습니다.'); setNotice('')
    } finally {
      if (url) { const release = url; setTimeout(() => URL.revokeObjectURL(release), 1000) }
    }
  }
  const odSelect = (label: string, value: Stop | null, setValue: (value: Stop | null) => void) => <div className="operations-od-stop"><label>{label} 노선<select aria-label={`${label} 노선`} value={value?.routeId ?? ''} onChange={e => setValue(e.target.value ? { routeId: e.target.value, stationId: '' } : null)}><option value="">노선 선택</option>{scenario.routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><label>{label}역<select aria-label={`${label}역`} value={value?.stationId ?? ''} disabled={!value?.routeId} onChange={e => value && setValue({ ...value, stationId: e.target.value })}><option value="">역 선택</option>{scenario.routes.find(r => r.id === value?.routeId)?.stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>
  const currentResult = results.at(-1)?.result
  const canCapture = !!applied && !dirty && !!currentResult && !currentResult.issues.length && currentResult.routes.length > 0 && currentResult.routes.every(r => r.valid) && applied.snapshots.length < 2
  return <Modal className="operations-dialog" title="운행·대안 분석" titleId="operations-title" description="직접 입력한 운행 계획을 같은 조건에서 비교합니다." closeLabel="분석 닫기" onClose={onClose} footer={<>
    {error ? <p role="alert">{error}</p> : notice ? <p role="status">{notice}</p> : null}<div className="operations-actions"><button type="button" className="operations-download" onClick={exportCsv} disabled={!applied || dirty}><Download size={15} aria-hidden="true"/>비교 CSV 저장</button><button type="button" onClick={onClose}>닫기</button><button type="button" className="operations-apply modal-primary" disabled={!route} onClick={apply}>운행 가정 적용</button></div>
  </>}>
        <section className="operations-section" aria-labelledby="operations-common-title"><h3 id="operations-common-title">공통 평가 조건</h3>
          <div className="operations-grid"><label>평가일<input type="date" aria-label="평가일" value={common.serviceDate} onChange={e => changeCommon({ ...common, serviceDate: e.target.value })}/></label><ClockField label="평가 시작" value={common.periodStart} onChange={periodStart => changeCommon({ ...common, periodStart })}/><ClockField label="평가 종료" value={common.periodEnd} onChange={periodEnd => changeCommon({ ...common, periodEnd })}/><NumberField label="접근 시간 (분)" value={common.access} onChange={access => changeCommon({ ...common, access })}/><NumberField label="이탈 시간 (분)" value={common.egress} onChange={egress => changeCommon({ ...common, egress })}/><NumberField label="환승 보행 (분/회)" value={common.transfer} onChange={transfer => changeCommon({ ...common, transfer })}/></div>
          <p className="operations-note">평가일은 사용자가 정한 대표일입니다. 모든 대안에 같은 조건을 적용하며 24시 이후는 25:00처럼 입력합니다. 평가 종료시각의 출발은 제외합니다.</p>
          <EvidenceFields value={common.evidence} prefix="공통" onChange={evidence => changeCommon({ ...common, evidence })}/>
        </section>
        <section className="operations-section" aria-labelledby="operations-profile-title"><h3 id="operations-profile-title">노선별 운행 가정</h3><label>분석 노선<select aria-label="분석 노선" value={routeId} onChange={e => setRouteId(e.target.value)}>{scenario.routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {route && draft ? <>
            {draft.basis.stations.length < 2 ? <p className="operations-warning">정차역이 2개 이상 필요합니다.</p> : null}
            <div className="operations-grid"><NumberField label="배차 간격 (분)" min={1 / 60} value={draft.headway} onChange={headway => changeProfile({ ...draft, headway })}/><NumberField label="중간역 정차 (초)" value={draft.dwell} onChange={dwell => changeProfile({ ...draft, dwell })}/><NumberField label="시점 회차 (초)" value={draft.turnStart} onChange={turnStart => changeProfile({ ...draft, turnStart })}/><NumberField label="종점 회차 (초)" value={draft.turnEnd} onChange={turnEnd => changeProfile({ ...draft, turnEnd })}/><NumberField label="차량 정원 (명/편성)" min={1} step="1" value={draft.capacity} onChange={capacity => changeProfile({ ...draft, capacity })}/><ClockField label="첫차 출발" value={draft.serviceStart} onChange={serviceStart => changeProfile({ ...draft, serviceStart })}/><ClockField label="운행 종료" value={draft.serviceEnd} onChange={serviceEnd => changeProfile({ ...draft, serviceEnd })}/></div>
            <div className="operations-table-wrap"><table className="operations-table"><caption>방향별 역간 주행시간</caption><thead><tr><th scope="col">구간</th><th scope="col">정방향 (초)</th><th scope="col">역방향 (초)</th></tr></thead><tbody>{draft.segments.map((segment, index) => <tr key={`${segment.fromStationId}:${segment.toStationId}`}><th scope="row">{draft.basis.stations[index]?.name} → {draft.basis.stations[index + 1]?.name}</th>{(['forward', 'reverse'] as const).map(direction => <td key={direction}><input type="number" min="0.001" step="any" aria-label={`${index + 1}구간 ${direction === 'forward' ? '정방향' : '역방향'} 주행 (초)`} value={segment[direction]} onChange={(e: ChangeEvent<HTMLInputElement>) => changeProfile({ ...draft, segments: draft.segments.map((s, i) => i === index ? { ...s, [direction]: e.target.value } : s) })}/></td>)}</tr>)}</tbody></table></div>
            <EvidenceFields value={draft.evidence} prefix="노선" onChange={evidence => changeProfile({ ...draft, evidence })}/>
          </> : <p>분석할 가상 노선을 먼저 만들어 주세요.</p>}
        </section>
        <section className="operations-section" aria-labelledby="operations-results-title"><h3 id="operations-results-title">기준안·대안 비교</h3>
          <div className="operations-actions"><button type="button" disabled={!canCapture || !!applied?.snapshots.some(s => s.label === '기준안')} onClick={() => capture('기준안')}>현재안을 기준안으로 고정</button><button type="button" disabled={!canCapture || !applied?.snapshots.some(s => s.label === '기준안') || !!applied?.snapshots.some(s => s.label === '대안 A')} onClick={() => capture('대안 A')}>현재안을 대안 A로 고정</button></div>
          {applied?.snapshots.map((snapshot, i) => <div key={`${snapshot.capturedAt}:${i}`} className="operations-snapshot"><span><strong>{snapshot.label}</strong> · {snapshot.capturedAt} · 자료 {snapshot.dataVersion}</span><button type="button" disabled={dirty} aria-label={`${snapshot.label} 삭제`} onClick={() => removeSnapshot(i)}>삭제</button></div>)}
          <p className="operations-note">고정한 선형·운행 가정을 보존합니다. 공통 평가 조건은 현재 입력을 모든 대안에 동일하게 적용합니다.</p>
          {dirty ? <p className="operations-warning" role="status">입력 변경 내용을 적용하면 결과를 다시 계산합니다.</p> : !applied ? <p className="operations-note">공통 조건과 노선별 운행 가정을 입력한 뒤 적용해 주세요.</p> : <>
            <div className="operations-comparisons">{results.map((col, i) => <article className="operations-result" key={i}><h4>{col.label}</h4>{col.result.issues.length ? <ul className="operations-warning">{col.result.issues.map((issue, j) => <li key={j}>{issue}</li>)}</ul> : null}
            </article>)}</div>
            <p className="operations-note">가상망의 명시적 환승 연결만 사용합니다. 기존 기준망의 실제 운행표는 포함하지 않습니다.</p>
            <div className="operations-table-wrap"><table className="operations-table operations-journey"><caption>통행 시간 분해 (분)</caption><thead><tr><th scope="col">항목</th>{results.map((col, i) => <th scope="col" key={i}>{col.label}</th>)}</tr></thead><tbody>{([['접근', 'accessMinutes'], ['대기', 'waitMinutes'], ['차내', 'inVehicleMinutes'], ['환승 보행', 'transferMinutes'], ['이탈', 'egressMinutes'], ['합계', 'totalMinutes']] as const).map(([label, key]) => <tr key={key}><th scope="row">{label}</th>{results.map((col, i) => <td key={i}>{decimal(col.result.journey?.[key] ?? null)}</td>)}</tr>)}</tbody></table></div>
          </>}
          <details className="operations-method"><summary><span>계산 방법·적용 범위</span><ChevronDown size={15} aria-hidden="true"/></summary><p>{methodology}</p><p>접근·이탈·환승 보행은 공통 입력값이며 도보망을 탐색하지 않습니다. OD·관측 자료와 검증된 모형이 없어 예상 승객, 혼잡도, 30·60분 기회 접근성 및 B/C는 산출하지 않습니다.</p></details>
        </section>
  </Modal>
}
