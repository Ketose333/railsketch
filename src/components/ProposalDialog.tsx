import { useEffect, useRef, useState } from 'react'
import type { Baseline } from '../lib/baseline'
import type { LineGeometry, Scenario } from '../types'
import { appendProposal, DEMAND_METRICS, parseDemandDataset, parseDemandStudy, parseProposalGeometry, readPlanningFile, referenceForLine, type DemandDataset, type ProposalReference } from '../lib/proposalPlanning'
import { parseScenario } from '../lib/scenario'
import Modal from './Modal'
import './ProposalDialog.css'

type Props = { baseline: Baseline; scenario: Scenario; apply: (next: Scenario, base: Scenario) => boolean; onClose: () => void }
export default function ProposalDialog({ baseline, scenario, apply, onClose }: Props) {
  const lines = baseline.lines.filter(l => l.status !== 'operating')
  const [lineId, setLineId] = useState(''), [sourceName, setSourceName] = useState(''), [sourceUrl, setSourceUrl] = useState(''), [sourceDate, setSourceDate] = useState(''), [usageTerms, setUsageTerms] = useState(''), [quality, setQuality] = useState<ProposalReference['alignmentSource']['quality']>('schematic'), [accuracy, setAccuracy] = useState('')
  const [geometryFile, setGeometryFile] = useState<{ geometry: LineGeometry; sha256: string } | null>(null)
  const [demandFile, setDemandFile] = useState<{ dataset: DemandDataset; sha256: string } | null>(null)
  const [radius, setRadius] = useState('800'), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const job = useRef(0)
  useEffect(() => { job.current++; setGeometryFile(null); setDemandFile(null); setBusy(false); setError(''); return () => { job.current++ } }, [scenario, baseline, lineId])
  const line = lines.find(l => l.id === lineId)
  const readFile = async (file: File, kind: 'geometry' | 'demand') => {
    const generation = ++job.current
    setError(''); setBusy(true)
    if (kind === 'geometry') setGeometryFile(null); else setDemandFile(null)
    try {
      const result = await readPlanningFile(file)
      if (generation !== job.current) return
      if (kind === 'geometry') setGeometryFile({ geometry: parseProposalGeometry(result.value), sha256: result.sha256 })
      else setDemandFile({ dataset: parseDemandDataset(result.value), sha256: result.sha256 })
    } catch (e) { if (generation === job.current) setError(e instanceof Error ? e.message : '자료를 읽지 못했습니다.') }
    finally { if (generation === job.current) setBusy(false) }
  }
  const applyFile = () => {
    try {
      if (!line || !geometryFile) throw Error('계획 노선과 제안 선형을 선택해 주세요.')
      const reference = referenceForLine(line, geometryFile.geometry, { name: sourceName, url: sourceUrl, date: sourceDate || null, crs: 'EPSG:4326', quality, accuracyMetres: accuracy.trim() ? Number(accuracy) : null, fileSha256: geometryFile.sha256, usageTerms })
      const next = parseScenario(appendProposal(scenario, reference))
      if (!apply(next, scenario)) throw Error('작업이 변경됐습니다. 현재 작업에서 자료를 다시 선택해 주세요.')
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : '제안 선형을 적용하지 못했습니다.') }
  }
  const applyDemand = () => {
    try {
      if (!demandFile) throw Error('수요 자료를 선택해 주세요.')
      const demandStudy = parseDemandStudy({ dataset: demandFile.dataset, fileSha256: demandFile.sha256, catchmentMetres: Number(radius) })
      if (!apply(parseScenario({ ...scenario, updatedAt: new Date().toISOString(), demandStudy }), scenario)) throw Error('작업이 변경됐습니다. 현재 작업에서 자료를 다시 선택해 주세요.')
      onClose()
    } catch (e) { setError(e instanceof Error ? e.message : '수요 자료를 적용하지 못했습니다.') }
  }
    <label>기준 계획 노선<select aria-label="기준 계획 노선" value={lineId} onChange={e => setLineId(e.target.value)}><option value="">노선 선택</option>{lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
    <label>제안 선형 GeoJSON<input key={lineId} type="file" accept=".json,.geojson,application/json" aria-label="제안 선형 GeoJSON" disabled={!line || busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'geometry') }}/></label>
    <label>선형 원천 기관<input aria-label="선형 원천 기관" maxLength={500} value={sourceName} onChange={e => setSourceName(e.target.value)}/></label>
    <label>선형 원천 URL<input aria-label="선형 원천 URL" type="url" maxLength={2000} value={sourceUrl} onChange={e => setSourceUrl(e.target.value)}/></label>
    <label>선형 자료 기준일<input aria-label="선형 자료 기준일" type="date" value={sourceDate} onChange={e => setSourceDate(e.target.value)}/></label>
    <label>선형 품질<select aria-label="선형 품질" value={quality} onChange={e => setQuality(e.target.value as typeof quality)}><option value="schematic">개략·분석용</option><option value="digitized">원 자료에서 좌표화</option><option value="surveyed">측량·설계 좌표</option></select></label>
    <label>원천 정밀도 (m, 미확인 시 비움)<input aria-label="원천 정밀도" type="number" min="0.001" max="100000" value={accuracy} onChange={e => setAccuracy(e.target.value)}/></label>
    <label>자료 이용 조건 또는 사용 승인 근거<input aria-label="자료 이용 조건" maxLength={1000} value={usageTerms} onChange={e => setUsageTerms(e.target.value)}/></label>
    <button type="button" className="modal-primary" disabled={!geometryFile || !line || busy} onClick={applyFile}>제안 선형으로 설계안 추가</button>
    <hr/>
    <p><a href="/data/proposal-demand-template.json" download>수요 자료 JSON 양식 받기</a></p>
    <label>수요 자료 JSON<input type="file" accept=".json,application/json" aria-label="수요 자료 JSON" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'demand') }}/></label>
    <label>역세권 반경 가정 (m)<input type="number" aria-label="역세권 반경 가정" min="100" max="3000" value={radius} onChange={e => setRadius(e.target.value)}/></label>
    {demandFile && <p>{demandFile.dataset.year}년 {DEMAND_METRICS[demandFile.dataset.metric]} · {demandFile.dataset.unit} · {demandFile.dataset.points.length}개 지점</p>}
    <button type="button" className="modal-primary" disabled={!demandFile || busy} onClick={applyDemand}>수요 비교 자료 적용</button>
  </Modal>
}
