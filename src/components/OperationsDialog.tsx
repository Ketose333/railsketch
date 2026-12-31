import { useMemo, useState, type ChangeEvent } from 'react'
import { ChevronDown, Download } from 'lucide-react'
import type { Scenario, ScenarioRoute } from '../types'
import { analyzeOperations, analyzeSnapshot, parseOperationsStudy, profileIsStale, profileLabel, profileStopIds, routeBasis, serviceKey, snapshotOperations, type Evidence, type OperationProfile, type OperationsStudy, type StudyConditions } from '../lib/operationsAnalysis'
import { parseScenario, scenarioHasBranches } from '../lib/scenario'
import { compareOperationJourneys, describeOperationChanges } from '../lib/operationsComparison'
import { estimateRunTimes, RUN_TIME_NOTE_PREFIX, runTimeNote, TRAIN_PRESETS } from '../lib/runTimeEstimate'
import Modal from './Modal'
import './OperationsDialog.css'

type Props = { scenario: Scenario; onApply: (study: OperationsStudy) => void; onClose: () => void }
type Stop = { routeId: string; stationId: string }
type EvidenceDraft = { sourceName: string; sourceUrl: string; baseYear: string; note: string }
type ConditionsDraft = { serviceDate: string; periodStart: string; periodEnd: string; access: string; egress: string; transfer: string; evidence: EvidenceDraft }
type ProfileDraft = Pick<OperationProfile, 'routeId' | 'serviceId' | 'serviceName' | 'serviceKind' | 'stopStationIds'> & { basis: OperationProfile['basis']; headway: string; dwell: string; turnStart: string; turnEnd: string; capacity: string; serviceStart: string; serviceEnd: string; segments: { fromStationId: string; toStationId: string; forward: string; reverse: string }[]; evidence: EvidenceDraft }
const evidenceDraft = (value?: Evidence): EvidenceDraft => ({ sourceName: value?.sourceName ?? '', sourceUrl: value?.sourceUrl ?? '', baseYear: value ? String(value.baseYear) : '', note: value?.note ?? '' })
const clock = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`
const decimal = (value: number | null, digits = 1) => value === null ? '—' : value.toLocaleString('ko-KR', { maximumFractionDigits: digits })
const methodology = '균등 배차·무작위 도착을 가정하여 기대 대기는 배차 간격의 절반. 계통별 배차를 합치지 않음. 구간 주행에는 정차시간을 포함하지 않으며 중간 정차역만 정차초를 더함. 필요 편성은 회차를 포함한 왕복시간/배차 간격의 올림, 예비차 미포함. 추월·공유 선로 용량·차량 운용은 검증하지 않으며 공급 정원은 수송 수요가 아님.'
function conditionsDraft(value?: StudyConditions): ConditionsDraft {
  return { serviceDate: value?.serviceDate ?? '', periodStart: value ? clock(value.periodStartMinutes) : '', periodEnd: value ? clock(value.periodEndMinutes) : '', access: value ? String(value.accessMinutes) : '', egress: value ? String(value.egressMinutes) : '', transfer: value ? String(value.transferWalkMinutes) : '', evidence: evidenceDraft(value?.evidence) }
}
function profileDraft(route: ScenarioRoute, profile?: OperationProfile): ProfileDraft {
  const basis = structuredClone(profile?.basis ?? routeBasis(route))
  return { routeId: route.id, ...(profile?.serviceId !== undefined && { serviceId: profile.serviceId, serviceName: profile.serviceName, serviceKind: profile.serviceKind, stopStationIds: profileStopIds(profile) }), basis, headway: profile ? String(profile.headwaySeconds / 60) : '', dwell: profile ? String(profile.dwellSeconds) : '', turnStart: profile ? String(profile.turnaroundStartSeconds) : '', turnEnd: profile ? String(profile.turnaroundEndSeconds) : '', capacity: profile ? String(profile.capacityPerTrain) : '', serviceStart: profile ? clock(profile.serviceStartMinutes) : '', serviceEnd: profile ? clock(profile.serviceEndMinutes) : '', segments: basis.stations.slice(1).map((station, i) => { const segment = profile?.segments.find(s => s.fromStationId === basis.stations[i].id && s.toStationId === station.id); return { fromStationId: basis.stations[i].id, toStationId: station.id, forward: segment ? String(segment.forwardSeconds) : '', reverse: segment ? String(segment.reverseSeconds) : '' } }), evidence: evidenceDraft(profile?.evidence) }
}
function initialDrafts(scenario: Scenario): Record<string, ProfileDraft> {
  return Object.fromEntries(scenario.routes.flatMap(route => {
    const matching = scenario.operationalStudy?.profiles.filter(profile => profile.routeId === route.id) ?? []
    return (matching.length ? matching.map(profile => profileDraft(route, profile)) : [profileDraft(route)]).map(draft => [serviceKey(draft), draft])
  }))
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
  return { routeId: route.id, ...(draft.serviceId !== undefined && { serviceId: draft.serviceId, serviceName: draft.serviceName, serviceKind: draft.serviceKind, stopStationIds: profileStopIds(draft) }), basis: structuredClone(draft.basis), headwaySeconds: numberInput(draft.headway, '배차 간격') * 60, dwellSeconds: numberInput(draft.dwell, '중간역 정차'), turnaroundStartSeconds: numberInput(draft.turnStart, '시점 회차'), turnaroundEndSeconds: numberInput(draft.turnEnd, '종점 회차'), capacityPerTrain: numberInput(draft.capacity, '차량 정원'), serviceStartMinutes: timeInput(draft.serviceStart, '첫차 출발'), serviceEndMinutes: timeInput(draft.serviceEnd, '운행 종료'), segments: draft.segments.map(s => ({ fromStationId: s.fromStationId, toStationId: s.toStationId, forwardSeconds: numberInput(s.forward, '정방향 주행'), reverseSeconds: numberInput(s.reverse, '역방향 주행') })), evidence: parseEvidence(draft.evidence) }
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
    rows.push([], ['대안', col.label, '고정 시각', col.capturedAt ?? '현재', '기준망 자료 버전', snapshot?.dataVersion ?? scenario.dataVersion], ['검증', ...col.result.issues], ['노선 ID', '노선', '계통 ID', '계통', '정방향 (초)', '역방향 (초)', '왕복·회차 (초)', '필요 편성 (편성)', '기간 출발/방향 (회)', '공급 정원/방향 (명)', '검증'])
    for (const r of col.result.routes) rows.push([r.routeId, r.routeName, r.serviceId, profileLabel(r), r.forwardSeconds, r.reverseSeconds, r.cycleSeconds, r.requiredTrainsets, r.departuresPerDirection, r.capacityPerDirection, r.issues.join(' / ')])
    const j = col.result.journey
    rows.push(['통행 (분)', '합계', '접근', '대기', '차내', '환승 보행', '이탈', '환승 횟수'], j ? ['통행 (분)', j.totalMinutes, j.accessMinutes, j.waitMinutes, j.inVehicleMinutes, j.transferMinutes, j.egressMinutes, j.transfers] : ['통행 (분)', '계산 불가'])
    if (j) for (const leg of j.legs) rows.push(['탑승 구간', leg.routeId, leg.routeName, leg.fromStationId, stationName(scenario, col, leg.routeId, leg.fromStationId), leg.toStationId, stationName(scenario, col, leg.routeId, leg.toStationId), leg.seconds, '초', leg.serviceId, profileLabel(leg)])
    for (const p of snapshot?.profiles ?? study.profiles) {
      rows.push(['운행계통', p.routeId, p.serviceId, profileLabel(p), p.serviceKind ?? 'local'], ['정차역', p.routeId, p.serviceId, profileLabel(p), JSON.stringify(profileStopIds(p)), JSON.stringify(profileStopIds(p).map(id => stationName(scenario, col, p.routeId, id)))])
      rows.push(['운행 근거', p.routeId, p.evidence.sourceName, p.evidence.baseYear, p.evidence.sourceUrl, p.evidence.note, p.serviceId, profileLabel(p)], ['배차/정차/시점 회차/종점 회차 (초)', p.routeId, p.headwaySeconds, p.dwellSeconds, p.turnaroundStartSeconds, p.turnaroundEndSeconds, p.serviceId, profileLabel(p)], ['정원 (명/편성)·운행 시간', p.routeId, p.capacityPerTrain, clock(p.serviceStartMinutes), clock(p.serviceEndMinutes), p.serviceId, profileLabel(p)])
      for (const segment of p.segments) rows.push(['구간 주행 (초)', p.routeId, segment.fromStationId, segment.toStationId, segment.forwardSeconds, segment.reverseSeconds, p.serviceId, profileLabel(p)])
      rows.push(['선형·정차 패턴', p.routeId, JSON.stringify(p.basis), p.serviceId, profileLabel(p)])
    }
  }
  for (const { journey, comparisons: columns } of compareOperationJourneys(scenario, study)) {
    rows.push([], ['저장한 통행', journey.id, journey.label], ['출발', journey.origin.routeId, journey.origin.stationId], ['도착', journey.destination.routeId, journey.destination.stationId])
    rows.push(['대안', '합계 (분)', '접근', '대기', '차내', '환승 보행', '이탈', '환승 횟수', '기준안 대비 (분)', '변경 이유', '검증'])
    for (const column of columns) {
      const j = column.result.journey
      rows.push([column.label, j?.totalMinutes, j?.accessMinutes, j?.waitMinutes, j?.inVehicleMinutes, j?.transferMinutes, j?.egressMinutes, j?.transfers, column.change.deltaMinutes, column.change.explanation, column.result.issues.join(' / ') || (j ? '' : '계산 불가')])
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
  const [drafts, setDrafts] = useState<Record<string, ProfileDraft>>(() => initialDrafts(scenario))
  const [routeId, setRouteId] = useState(scenario.routes[0]?.id ?? '')
  const [selectedServices, setSelectedServices] = useState<Record<string, string>>({})
  const [dirty, setDirty] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [origin, setOrigin] = useState<Stop | null>(() => scenario.operationalStudy?.journeys?.[0]?.origin ?? null), [destination, setDestination] = useState<Stop | null>(() => scenario.operationalStudy?.journeys?.[0]?.destination ?? null)
  const [trainId, setTrainId] = useState(TRAIN_PRESETS[0].id)
  const [journeyName, setJourneyName] = useState('')
  const [inputsOpen, setInputsOpen] = useState(!scenario.operationalStudy?.journeys?.length)
  const route = scenario.routes.find(r => r.id === routeId), routeDrafts = Object.entries(drafts).filter(([, draft]) => draft.routeId === routeId)
  const draftKey = routeDrafts.some(([key]) => key === selectedServices[routeId]) ? selectedServices[routeId] : routeDrafts[0]?.[0] ?? ''
  const draft = drafts[draftKey]
  const stale = !!route && !!draft && profileIsStale({ routeId, basis: draft.basis } as OperationProfile, route)
  const results = useMemo(() => applied && !dirty ? comparisons(scenario, applied, origin, destination) : [], [scenario, applied, dirty, origin, destination])
  const journeyComparisons = useMemo(() => applied && !dirty ? compareOperationJourneys(scenario, applied) : [], [scenario, applied, dirty])
  const operationChanges = useMemo(() => applied && !dirty ? describeOperationChanges(scenario, applied) : [], [scenario, applied, dirty])
  const changed = () => { setDirty(true); setError(''); setNotice('') }
  const changeCommon = (next: ConditionsDraft) => { setCommon(next); changed() }
  const changeProfile = (next: ProfileDraft) => { setDrafts(previous => ({ ...previous, [draftKey]: next })); changed() }
  const train = TRAIN_PRESETS.find(item => item.id === trainId) ?? TRAIN_PRESETS[0]
  const fillRunTimes = (overwrite: boolean) => {
    if (!route || !draft || stale) return
    try {
      const estimates = estimateRunTimes(route, profileStopIds(draft), train)
      let filled = 0
      const fill = (current: string, seconds: number) => { if (!overwrite && current.trim()) return current; filled++; return String(seconds) }
      const segments = draft.segments.map((segment, index) => { const estimate = estimates[index]; return estimate ? { ...segment, forward: fill(segment.forward, estimate.forwardSeconds), reverse: fill(segment.reverse, estimate.reverseSeconds) } : segment })
      const missing = estimates.filter(estimate => !estimate).length, missingText = missing ? ` 선 위에 없는 역이 낀 ${missing}개 구간은 계산하지 못했습니다.` : ''
      if (!filled) { setError(''); setNotice(`채울 칸이 없습니다.${missingText}`); return }
      const note = [...draft.evidence.note.split('\n').filter(line => !line.startsWith(RUN_TIME_NOTE_PREFIX)), runTimeNote(train)].join('\n').replace(/^\n+/, '')
      if (note.length > 2000) throw Error('노선 메모가 길어 계산 조건을 남길 수 없습니다. 메모를 줄여 주세요.')
      changeProfile({ ...draft, segments, evidence: { ...draft.evidence, note } })
      setNotice(`${train.label} 기준 추정값으로 ${filled}칸을 채웠습니다.${missingText} 확인한 뒤 운행 가정을 적용해 주세요.`)
    } catch (e) { setError(e instanceof Error ? e.message : '주행시간을 계산하지 못했습니다.'); setNotice('') }
  }
  const addExpress = () => {
    if (!route || Object.keys(drafts).length >= 50) return
    const basis = structuredClone(draft?.basis ?? routeBasis(route)), number = routeDrafts.filter(([, item]) => item.serviceKind === 'express').length + 1
    const next: ProfileDraft = { ...profileDraft(route), basis, serviceId: crypto.randomUUID(), serviceName: number === 1 ? '급행' : `급행 ${number}`, serviceKind: 'express', stopStationIds: basis.stations.map(station => station.id), segments: basis.stations.slice(1).map((station, index) => ({ fromStationId: basis.stations[index].id, toStationId: station.id, forward: '', reverse: '' })) }
    const key = serviceKey(next)
    setDrafts(previous => ({ ...previous, [key]: next })); setSelectedServices(previous => ({ ...previous, [routeId]: key })); changed()
  }
  const removeService = () => {
    if (!route || !draft?.serviceId) return
    setDrafts(previous => {
      const next = { ...previous }; delete next[draftKey]
      if (!Object.values(next).some(item => item.routeId === routeId)) { const blank = profileDraft(route); next[serviceKey(blank)] = blank }
      return next
    })
    setSelectedServices(previous => { const next = { ...previous }; delete next[routeId]; return next }); changed()
  }
  const reviewRoute = () => {
    if (!route) return
    const basis = routeBasis(route)
    setDrafts(previous => Object.fromEntries(Object.entries(previous).map(([key, item]) => {
      if (item.routeId !== routeId) return [key, item]
      const retained = new Set(profileStopIds(item)), stopStationIds = basis.stations.filter((station, index) => item.serviceKind !== 'express' || index === 0 || index === basis.stations.length - 1 || retained.has(station.id)).map(station => station.id)
      return [key, { ...item, basis: structuredClone(basis), ...(item.serviceId !== undefined && { stopStationIds }), segments: basis.stations.slice(1).map((station, index) => ({ fromStationId: basis.stations[index].id, toStationId: station.id, forward: '', reverse: '' })) }]
    })))
    changed()
  }
  const persist = (study: OperationsStudy) => {
    const checked = parseOperationsStudy(study)
    parseScenario({ ...scenario, operationalStudy: checked })
    onApply(checked); setApplied(checked); setDirty(false); setError('')
    return checked
  }
  const apply = () => {
    try {
      const conditions: StudyConditions = { serviceDate: common.serviceDate, periodStartMinutes: timeInput(common.periodStart, '평가 시작'), periodEndMinutes: timeInput(common.periodEnd, '평가 종료'), accessMinutes: numberInput(common.access, '접근 시간'), egressMinutes: numberInput(common.egress, '이탈 시간'), transferWalkMinutes: numberInput(common.transfer, '환승 보행'), evidence: parseEvidence(common.evidence) }
      if (route && (!draft || !hasProfileInput(draft))) throw Error('선택 계통의 운행 가정을 입력해 주세요.')
      const profiles = scenario.routes.flatMap(r => Object.values(drafts).filter(item => item.routeId === r.id && (item.serviceId !== undefined || hasProfileInput(item))).map(item => { try { return parseProfile(r, item) } catch (e) { throw Error(`${r.name} ${profileLabel(item)}: ${e instanceof Error ? e.message : '운행 입력을 확인해 주세요.'}`) } }))
      persist({ schemaVersion: 1, conditions, profiles, snapshots: applied?.snapshots ?? [], ...(applied?.journeys !== undefined && { journeys: applied.journeys }) }); setNotice('운행 가정을 적용했습니다. 시나리오 저장·JSON에 함께 보존됩니다.')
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
  const addJourney = () => {
    if (!applied || dirty || !origin?.stationId || !destination?.stationId) return
    try {
      const journeys = applied.journeys ?? []
      if (journeys.some(j => j.origin.routeId === origin.routeId && j.origin.stationId === origin.stationId && j.destination.routeId === destination.routeId && j.destination.stationId === destination.stationId)) throw Error('이미 비교 목록에 있는 통행입니다.')
      const label = journeyName.trim() || `${scenario.routes.find(r => r.id === origin.routeId)?.stations.find(s => s.id === origin.stationId)?.name ?? '출발'} → ${scenario.routes.find(r => r.id === destination.routeId)?.stations.find(s => s.id === destination.stationId)?.name ?? '도착'}`
      persist({ ...applied, journeys: [...journeys, { id: crypto.randomUUID(), label, origin: { ...origin }, destination: { ...destination } }] })
      setJourneyName(''); setNotice('통행을 비교 목록에 추가했습니다. 시나리오 저장·JSON에 함께 보존됩니다.')
    } catch (e) { setError(e instanceof Error ? e.message : '통행을 추가하지 못했습니다.') }
  }
  const removeJourney = (id: string) => {
    if (!applied || dirty) return
    try { persist({ ...applied, journeys: applied.journeys?.filter(j => j.id !== id) ?? [] }); setNotice('비교 목록에서 통행을 삭제했습니다.') }
    catch (e) { setError(e instanceof Error ? e.message : '통행을 삭제하지 못했습니다.') }
  }
  const endpointName = (stop: Stop) => scenario.routes.find(r => r.id === stop.routeId)?.stations.find(s => s.id === stop.stationId)?.name || applied?.snapshots.flatMap(s => s.profiles).find(p => p.routeId === stop.routeId)?.basis.stations.find(s => s.id === stop.stationId)?.name || '삭제되거나 확인되지 않은 역'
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
        {scenarioHasBranches(scenario) && <p className="small-note">노선 분기는 아직 운행 분석에 반영되지 않아 본선만 계산합니다.</p>}
        <section className="operations-section operations-question" aria-labelledby="operations-question-title">
          <h3 id="operations-question-title">어떤 통행이 달라졌나요?</h3>
          <p className="operations-note">같은 조건에서 기준안과 대안을 비교합니다. 빨라지는 통행과 느려지는 통행을 함께 확인하세요.</p>
          {applied?.conditions.evidence.sourceName.includes('합성') ? <p className="operations-example-note">합성 예제입니다. 역 위치와 운행시간은 비교 체험용 가정이며 실제 운행 자료가 아닙니다.</p> : null}
          {operationChanges.length ? <div className="operations-assumption-changes"><h4>기준안에서 바꾼 운행 조건</h4><ul>{operationChanges.map((change, index) => <li key={index}>{change}</li>)}</ul></div> : null}
          {dirty ? <p role="status" className="operations-warning">운행 가정을 적용하면 저장한 통행의 차이를 다시 계산합니다.</p> : journeyComparisons.length ? <div className="operations-journey-cards">{journeyComparisons.map(({ journey, comparisons: columns }) => <article className="operations-journey-card" key={journey.id}>
            <div className="operations-journey-heading"><h4>{journey.label}</h4><button type="button" aria-label={`${journey.label} 비교 삭제`} onClick={() => removeJourney(journey.id)}>삭제</button></div>
            <p className="operations-endpoints">{endpointName(journey.origin)} → {endpointName(journey.destination)}</p>
            <dl className="operations-trip-times">{columns.map(column => <div key={column.label}><dt>{column.label}</dt><dd>{column.result.journey ? `${decimal(column.result.journey.totalMinutes)}분` : '계산 불가'}</dd></div>)}</dl>
            {columns.filter(column => column.label !== '기준안').map(column => <div className="operations-change" data-change={column.change.status} key={column.label}><strong>{column.label}</strong><p>{column.change.explanation}</p>{!column.result.journey ? <p>{column.result.issues.join(' ') || '역·환승 연결·운행시간을 확인해 주세요.'}</p> : null}</div>)}
            <button type="button" onClick={() => { setOrigin({ ...journey.origin }); setDestination({ ...journey.destination }); document.getElementById('operations-selected-journey')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }) }}>시간 분해 보기</button>
          </article>)}</div> : <p className="operations-note">아래에서 출발역과 도착역을 고른 뒤 비교 목록에 추가하세요. 최대 20개 통행을 저장할 수 있습니다.</p>}
          <p className="operations-note">통행별 차이는 승객 수로 가중한 전체 편익이 아닙니다. 각 계통의 기대 대기는 배차의 절반으로 계산하며 추월·선로 용량은 검증하지 않습니다.</p>
        </section>
        <details className="operations-inputs" open={inputsOpen} onToggle={event => setInputsOpen(event.currentTarget.open)}><summary>운행 조건 바꾸기</summary>
        <section className="operations-section" aria-labelledby="operations-common-title"><h3 id="operations-common-title">공통 평가 조건</h3>
          <div className="operations-grid"><label>평가일<input type="date" aria-label="평가일" value={common.serviceDate} onChange={e => changeCommon({ ...common, serviceDate: e.target.value })}/></label><ClockField label="평가 시작" value={common.periodStart} onChange={periodStart => changeCommon({ ...common, periodStart })}/><ClockField label="평가 종료" value={common.periodEnd} onChange={periodEnd => changeCommon({ ...common, periodEnd })}/><NumberField label="접근 시간 (분)" value={common.access} onChange={access => changeCommon({ ...common, access })}/><NumberField label="이탈 시간 (분)" value={common.egress} onChange={egress => changeCommon({ ...common, egress })}/><NumberField label="환승 보행 (분/회)" value={common.transfer} onChange={transfer => changeCommon({ ...common, transfer })}/></div>
          <p className="operations-note">평가일은 사용자가 정한 대표일입니다. 모든 대안에 같은 조건을 적용하며 24시 이후는 25:00처럼 입력합니다. 평가 종료시각의 출발은 제외합니다.</p>
          <EvidenceFields value={common.evidence} prefix="공통" onChange={evidence => changeCommon({ ...common, evidence })}/>
        </section>
        <section className="operations-section" aria-labelledby="operations-profile-title"><h3 id="operations-profile-title">노선별 운행 가정</h3><label>분석 노선<select aria-label="분석 노선" value={routeId} onChange={e => setRouteId(e.target.value)}>{scenario.routes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {route && draft ? <>
            <div className="operations-service-controls"><label>운행계통<select aria-label="운행계통" value={draftKey} onChange={e => setSelectedServices(previous => ({ ...previous, [routeId]: e.target.value }))}>{routeDrafts.map(([key, item]) => <option key={key} value={key}>{profileLabel(item)}</option>)}</select></label><button type="button" onClick={addExpress} disabled={Object.keys(drafts).length >= 50 || route.stations.length < 2}>급행 추가</button><button type="button" className="danger-button" onClick={removeService} disabled={draft.serviceId === undefined}>계통 삭제</button></div>
            {draft.serviceId !== undefined && <label className="operations-service-name">계통 이름<input aria-label="계통 이름" value={draft.serviceName ?? ''} maxLength={100} onChange={e => changeProfile({ ...draft, serviceName: e.target.value })}/></label>}
            {stale ? <div className="operations-warning" role="status"><p>선형·정차 패턴이 바뀌어 기존 가정을 사용할 수 없습니다. 현재 노선으로 재검토하면 모든 계통의 구간 주행시간을 비웁니다.</p><button type="button" onClick={reviewRoute}>현재 노선으로 재검토</button></div> : null}
            {draft.basis.stations.length < 2 ? <p className="operations-warning">정차역이 2개 이상 필요합니다.</p> : null}
            <h4>정차역</h4><div className="operations-stops" role="group" aria-label="계통 정차역">{draft.basis.stations.map((station, index) => <label key={station.id}><input type="checkbox" aria-label={`${station.name} 정차`} checked={profileStopIds(draft).includes(station.id)} disabled={draft.serviceKind !== 'express' || index === 0 || index === draft.basis.stations.length - 1} onChange={e => { const stops = new Set(profileStopIds(draft)); if (e.target.checked) stops.add(station.id); else stops.delete(station.id); changeProfile({ ...draft, stopStationIds: draft.basis.stations.filter(station => stops.has(station.id)).map(station => station.id) }) }}/><span>{station.name}</span></label>)}</div>
            <div className="operations-grid"><NumberField label="배차 간격 (분)" min={1 / 60} value={draft.headway} onChange={headway => changeProfile({ ...draft, headway })}/><NumberField label="중간역 정차 (초)" value={draft.dwell} onChange={dwell => changeProfile({ ...draft, dwell })}/><NumberField label="시점 회차 (초)" value={draft.turnStart} onChange={turnStart => changeProfile({ ...draft, turnStart })}/><NumberField label="종점 회차 (초)" value={draft.turnEnd} onChange={turnEnd => changeProfile({ ...draft, turnEnd })}/><NumberField label="차량 정원 (명/편성)" min={1} step="1" value={draft.capacity} onChange={capacity => changeProfile({ ...draft, capacity })}/><ClockField label="첫차 출발" value={draft.serviceStart} onChange={serviceStart => changeProfile({ ...draft, serviceStart })}/><ClockField label="운행 종료" value={draft.serviceEnd} onChange={serviceEnd => changeProfile({ ...draft, serviceEnd })}/></div>
            <p className="operations-note">양방향 첫차·배차가 같은 균등 운행을 가정합니다. 통과역 사이도 주행시간을 입력하며 정차시간은 제외합니다.</p>
            <div className="operations-service-controls"><label>차량 성능<select aria-label="차량 성능" value={train.id} onChange={e => setTrainId(e.target.value)}>{TRAIN_PRESETS.map(item => <option key={item.id} value={item.id}>{item.label} · 최고 {item.maxSpeedKmh}km/h</option>)}</select></label><button type="button" disabled={stale || draft.segments.length === 0} onClick={() => fillRunTimes(false)}>빈칸 계산해 채우기</button><button type="button" disabled={stale || draft.segments.length === 0} onClick={() => fillRunTimes(true)}>모든 구간 다시 계산</button></div>
            <p className="operations-note">선형 길이·곡선 반경과 차량 성능으로 추정한 값입니다. 기울기·신호는 반영하지 않으며, 꺾인 앵커는 급곡선으로 계산합니다. 정차역이나 차량 성능을 바꾸면 다시 계산해 주세요.</p>
            <div className="operations-table-wrap"><table className="operations-table"><caption>방향별 역간 주행시간</caption><thead><tr><th scope="col">구간</th><th scope="col">정방향 (초)</th><th scope="col">역방향 (초)</th></tr></thead><tbody>{draft.segments.map((segment, index) => <tr key={`${segment.fromStationId}:${segment.toStationId}`}><th scope="row">{draft.basis.stations[index]?.name} → {draft.basis.stations[index + 1]?.name}</th>{(['forward', 'reverse'] as const).map(direction => <td key={direction}><input type="number" min="0.001" step="any" aria-label={`${index + 1}구간 ${direction === 'forward' ? '정방향' : '역방향'} 주행 (초)`} value={segment[direction]} onChange={(e: ChangeEvent<HTMLInputElement>) => changeProfile({ ...draft, segments: draft.segments.map((s, i) => i === index ? { ...s, [direction]: e.target.value } : s) })}/></td>)}</tr>)}</tbody></table></div>
            <EvidenceFields value={draft.evidence} prefix="노선" onChange={evidence => changeProfile({ ...draft, evidence })}/>
          </> : <p>분석할 가상 노선을 먼저 만들어 주세요.</p>}
        </section>
        </details>
        <section className="operations-section" aria-labelledby="operations-results-title"><h3 id="operations-results-title">기준안·대안 비교</h3>
          <div className="operations-actions"><button type="button" disabled={!canCapture || !!applied?.snapshots.some(s => s.label === '기준안')} onClick={() => capture('기준안')}>현재안을 기준안으로 고정</button><button type="button" disabled={!canCapture || !applied?.snapshots.some(s => s.label === '기준안') || !!applied?.snapshots.some(s => s.label === '대안 A')} onClick={() => capture('대안 A')}>현재안을 대안 A로 고정</button></div>
          {applied?.snapshots.map((snapshot, i) => <div key={`${snapshot.capturedAt}:${i}`} className="operations-snapshot"><span><strong>{snapshot.label}</strong> · {snapshot.capturedAt} · 자료 {snapshot.dataVersion}</span><button type="button" disabled={dirty} aria-label={`${snapshot.label} 삭제`} onClick={() => removeSnapshot(i)}>삭제</button></div>)}
          <p className="operations-note">고정한 선형·운행 가정을 보존합니다. 공통 평가 조건은 현재 입력을 모든 대안에 동일하게 적용합니다.</p>
          {dirty ? <p className="operations-warning" role="status">입력 변경 내용을 적용하면 결과를 다시 계산합니다.</p> : !applied ? <p className="operations-note">공통 조건과 노선별 운행 가정을 입력한 뒤 적용해 주세요.</p> : <>
            <div className="operations-comparisons">{results.map((col, i) => <article className="operations-result" key={i}><h4>{col.label}</h4>{col.result.issues.length ? <ul className="operations-warning">{col.result.issues.map((issue, j) => <li key={j}>{issue}</li>)}</ul> : null}
              {col.result.routes.map((r, index) => <div className="operations-route-result" key={`${serviceKey(r)}:${index}`}><h5>{r.routeName}{r.serviceName ? ` · ${r.serviceName}` : ''}</h5>{r.valid ? <dl><div><dt>정방향 / 역방향</dt><dd>{decimal(r.forwardSeconds === null ? null : r.forwardSeconds / 60)} / {decimal(r.reverseSeconds === null ? null : r.reverseSeconds / 60)}분</dd></div><div><dt>왕복·회차</dt><dd>{decimal(r.cycleSeconds === null ? null : r.cycleSeconds / 60)}분</dd></div><div><dt>필요 편성</dt><dd>{decimal(r.requiredTrainsets, 0)}편성</dd></div><div><dt>기간 출발 / 방향</dt><dd>{decimal(r.departuresPerDirection, 0)}회</dd></div><div><dt>공급 정원 / 방향</dt><dd>{decimal(r.capacityPerDirection, 0)}명</dd></div></dl> : <p className="operations-warning">{r.issues.join(' · ') || '가정을 확인해 주세요.'}</p>}</div>)}
            </article>)}</div>
            <h4 id="operations-selected-journey">선택 통행</h4><div className="operations-od">{odSelect('출발', origin, setOrigin)}{odSelect('도착', destination, setDestination)}</div>
            <div className="operations-journey-save"><label>통행 이름 (선택)<input aria-label="통행 이름" maxLength={100} value={journeyName} onChange={event => setJourneyName(event.target.value)}/></label><button type="button" disabled={!origin?.stationId || !destination?.stationId || (applied.journeys?.length ?? 0) >= 20} onClick={addJourney}>비교 목록에 추가</button></div>
            <p className="operations-note">가상망의 명시적 환승 연결만 사용합니다. 기존 기준망의 실제 운행표는 포함하지 않습니다.</p>
            <div className="operations-table-wrap"><table className="operations-table operations-journey"><caption>통행 시간 분해 (분)</caption><thead><tr><th scope="col">항목</th>{results.map((col, i) => <th scope="col" key={i}>{col.label}</th>)}</tr></thead><tbody>{([['접근', 'accessMinutes'], ['대기', 'waitMinutes'], ['차내', 'inVehicleMinutes'], ['환승 보행', 'transferMinutes'], ['이탈', 'egressMinutes'], ['합계', 'totalMinutes']] as const).map(([label, key]) => <tr key={key}><th scope="row">{label}</th>{results.map((col, i) => <td key={i}>{decimal(col.result.journey?.[key] ?? null)}</td>)}</tr>)}</tbody></table></div>
            {results.map((col, i) => col.result.journey ? <p key={i} className="operations-note">{col.label}: {col.result.journey.legs.map(l => `${l.routeName}${l.serviceName ? ` ${l.serviceName}` : ''} ${stationName(scenario, col, l.routeId, l.fromStationId)} → ${stationName(scenario, col, l.routeId, l.toStationId)}`).join(' · ')} · 환승 {col.result.journey.transfers}회</p> : origin?.stationId && destination?.stationId ? <p key={i} className="operations-warning">{col.label}: 선택 통행을 계산할 수 없습니다. 역·환승 연결·운행시간을 확인해 주세요.</p> : null)}
          </>}
          <details className="operations-method"><summary><span>계산 방법·적용 범위</span><ChevronDown size={15} aria-hidden="true"/></summary><p>{methodology}</p><p>접근·이탈·환승 보행은 공통 입력값이며 도보망을 탐색하지 않습니다. OD·관측 자료와 검증된 모형이 없어 예상 승객, 혼잡도, 30·60분 기회 접근성 및 B/C는 산출하지 않습니다.</p></details>
        </section>
  </Modal>
}
