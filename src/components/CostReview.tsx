import { useEffect, useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { ScenarioRoute } from '../types'
import { routeAlignment, sampleAlignmentSegments } from '../lib/alignment'
import { estimateProposalCost, parseRouteCostStudy, type RouteCostStudy, type SectionKind } from '../lib/proposalCosts'

type Props = { route: ScenarioRoute; selectedSegment: number | null; onApply?: (study: RouteCostStudy) => void }
const kinds: Record<SectionKind, string> = { new: '신설', reuse: '기존선 활용', unknown: '미분류' }
const km = (metres: number) => `${(metres / 1000).toFixed(2)}km`
const money = (value: number) => `${Math.round(value).toLocaleString('ko-KR')}원`

export default function CostReview({ route, selectedSegment, onApply }: Props) {
  const count = useMemo(() => sampleAlignmentSegments(routeAlignment(route)).length, [route.geometry, route.alignment])
  const saved = route.costStudy
  const savedKey = JSON.stringify(saved)
  const [sectionKinds, setKinds] = useState<SectionKind[]>([])
  const [year, setYear] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [newLow, setNewLow] = useState(''), [newHigh, setNewHigh] = useState('')
  const [reuseLow, setReuseLow] = useState(''), [reuseHigh, setReuseHigh] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    const profile = savedKey ? JSON.parse(savedKey) as RouteCostStudy : undefined
    setKinds(profile ? [...profile.sectionKinds] : Array.from({ length: count }, () => 'unknown'))
    setYear(profile ? String(profile.baseYear) : '')
    setSourceName(profile?.sourceName ?? ''); setSourceUrl(profile?.sourceUrl ?? '')
    setNewLow(profile?.newUnitCost ? String(profile.newUnitCost.low) : ''); setNewHigh(profile?.newUnitCost ? String(profile.newUnitCost.high) : '')
    setReuseLow(profile?.reuseUnitCost ? String(profile.reuseUnitCost.low) : ''); setReuseHigh(profile?.reuseUnitCost ? String(profile.reuseUnitCost.high) : '')
    setError('')
    // Geometry edits must not reset in-progress source or rate entries.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.id, savedKey])
  if (!count) return null
  const estimate = saved ? estimateProposalCost(route, saved) : null
  const selected = selectedSegment !== null && selectedSegment >= 0 && selectedSegment < count ? selectedSegment : null
  const apply = () => {
    try {
      if (sectionKinds.length !== count || !count) throw Error('선형 구간 수가 바뀌었습니다. 현재 선형의 구간 분류를 다시 지정해 주세요.')
      const pair = (low: string, high: string) => !low.trim() && !high.trim() ? null : { low: Number(low), high: Number(high) }
      const study = parseRouteCostStudy({ schemaVersion: 1, basisGeometry: structuredClone(route.geometry), sectionKinds, baseYear: Number(year), sourceName, sourceUrl: sourceUrl.trim() || null, newUnitCost: pair(newLow, newHigh), reuseUnitCost: pair(reuseLow, reuseHigh) })
      onApply?.(study); setError('')
    } catch (e) { setError(e instanceof Error ? e.message : '공사비 가정을 확인해 주세요.') }
  }
  return <details className="cost-review panel-disclosure" aria-label="공사비 비교">
    <summary><span>공사비 범위 비교</span><ChevronDown className="disclosure-chevron" size={14} aria-hidden="true"/></summary>
    <p>신설·기존선 활용 구간을 직접 지정하고 출처 단가 또는 사용자 가정을 입력하세요. 단위는 원/km입니다.</p>
    {estimate && <>
      <p>신설 {km(estimate.newMetres)} · 기존선 활용 {km(estimate.reuseMetres)} · 미분류 {km(estimate.unknownMetres)}</p>
      <p>{estimate.stale ? '선형이 변경되어 구간 분류와 단가의 재적용이 필요합니다.' : estimate.low === null || estimate.high === null ? '미분류 구간 또는 적용 단가가 없어 총액을 계산할 수 없습니다.' : `범위 ${money(estimate.low)} ~ ${money(estimate.high)} (${saved!.baseYear}년 기준)`}</p>
      <p>근거: {saved!.sourceName}{saved!.sourceUrl && <> · <a href={saved!.sourceUrl} target="_blank" rel="noreferrer">출처</a></>}</p>
    </>}
    {onApply && <>
      <div className="actions">
        <button onClick={() => setKinds(Array.from({ length: count }, () => 'new'))}>전 구간 신설</button>
        <button onClick={() => setKinds(Array.from({ length: count }, () => 'reuse'))}>전 구간 기존선 활용</button>
        <button onClick={() => setKinds(Array.from({ length: count }, () => 'unknown'))}>구간 분류 초기화</button>
      </div>
      <label className="field-label">선택 구간 {selected === null ? '(지도에서 구간 선택)' : selected + 1}
        <select aria-label="선택 구간 건설 방식" disabled={selected === null || sectionKinds.length !== count} value={selected === null ? 'unknown' : sectionKinds[selected] ?? 'unknown'} onChange={e => setKinds(previous => previous.map((kind, i) => i === selected ? e.target.value as SectionKind : kind))}>
          {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p>현재 입력: 신설 {sectionKinds.filter(k => k === 'new').length}개 · 활용 {sectionKinds.filter(k => k === 'reuse').length}개 · 미분류 {sectionKinds.filter(k => k === 'unknown').length}개</p>
      {sectionKinds.length !== count && <p role="status">선형 구간 수가 바뀌었습니다. 분류 초기화 또는 전 구간 지정을 선택하세요.</p>}
      <label className="field-label">자료 기준연도<input type="number" min="1900" max="2200" value={year} onChange={e => setYear(e.target.value)} /></label>
      <label className="field-label">단가 출처 또는 사용자 가정 설명<input maxLength={500} value={sourceName} onChange={e => setSourceName(e.target.value)} /></label>
      <label className="field-label">출처 URL (선택)<input type="url" maxLength={2000} value={sourceUrl} onChange={e => setSourceUrl(e.target.value)} /></label>
      <label className="field-label">신설 하한 (원/km)<input type="number" value={newLow} onChange={e => setNewLow(e.target.value)} /></label>
      <label className="field-label">신설 상한 (원/km)<input type="number" value={newHigh} onChange={e => setNewHigh(e.target.value)} /></label>
      <label className="field-label">기존선 활용 하한 (원/km)<input type="number" value={reuseLow} onChange={e => setReuseLow(e.target.value)} /></label>
      <label className="field-label">기존선 활용 상한 (원/km)<input type="number" value={reuseHigh} onChange={e => setReuseHigh(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button className="panel-action" onClick={apply}>공사비 가정 적용</button>
    </>}
    <p>토지·차량·구조물 상세 비용은 포함하지 않습니다. 입력 단가를 곱한 비교값이며 투자 판단이나 공인 공사비 산정 결과가 아닙니다.</p>
  </details>
}
