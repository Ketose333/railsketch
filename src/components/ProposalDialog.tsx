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
  return <Modal className="proposal-dialog" title="제안 노선 설계 자료" description="실제 계획 노선의 선형 파일로 설계안을 시작합니다. 원래 모양과 출처는 작업 파일에 함께 저장됩니다." onClose={onClose} footer={busy || error ? <>{busy && <p role="status">자료를 확인하고 있습니다.</p>}{error && <p role="alert">{error}</p>}</> : undefined}>
    <label>기준 계획 노선<select aria-label="기준 계획 노선" value={lineId} onChange={e => setLineId(e.target.value)}><option value="">노선 선택</option>{lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
    {line && <div className="proposal-source"><a href={line.sourceUrl} target="_blank" rel="noopener noreferrer">{line.sourceName} 계획 자료</a><p>{line.note}</p><p>이 계획 노선은 정확한 선형 좌표가 없습니다. 원 자료의 선형 파일을 따로 올려 주세요.</p></div>}
    <label>제안 선형 GeoJSON<input key={lineId} type="file" accept=".json,.geojson,application/json" aria-label="제안 선형 GeoJSON" disabled={!line || busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'geometry') }}/></label>
    <p className="small-note">노선 모양이 담긴 GeoJSON 파일을 올려 주세요. 선 하나만 읽으며 점 2,000개, 2MB까지 가능합니다.</p>
    <label>선형 원천 기관<input aria-label="선형 원천 기관" maxLength={500} value={sourceName} onChange={e => setSourceName(e.target.value)}/></label>
    <label>선형 원천 URL<input aria-label="선형 원천 URL" type="url" maxLength={2000} value={sourceUrl} onChange={e => setSourceUrl(e.target.value)}/></label>
    <label>선형 자료 기준일<input aria-label="선형 자료 기준일" type="date" value={sourceDate} onChange={e => setSourceDate(e.target.value)}/></label>
    <label>선형 품질<select aria-label="선형 품질" value={quality} onChange={e => setQuality(e.target.value as typeof quality)}><option value="schematic">개략·분석용</option><option value="digitized">원 자료에서 좌표화</option><option value="surveyed">측량·설계 좌표</option></select></label>
    <label>원천 정밀도 (m, 미확인 시 비움)<input aria-label="원천 정밀도" type="number" min="0.001" max="100000" value={accuracy} onChange={e => setAccuracy(e.target.value)}/></label>
    <label>자료 이용 조건 또는 사용 승인 근거<input aria-label="자료 이용 조건" maxLength={1000} value={usageTerms} onChange={e => setUsageTerms(e.target.value)}/></label>
    {geometryFile && <p>좌표 {geometryFile.geometry.coordinates.length}개를 읽었습니다. 출처와 품질은 입력한 그대로 저장되니, 실제 자료와 맞는지 한 번 확인해 주세요.</p>}
    <button type="button" className="modal-primary" disabled={!geometryFile || !line || busy} onClick={applyFile}>제안 선형으로 설계안 추가</button>
    <hr/>
    <h3>수요 근거로 대안 비교</h3><p>인구, 일자리, 통행량 같은 자료 파일을 넣으면 대안마다 새 역 주변의 합계를 비교합니다. 예상 이용객 수를 계산하지는 않습니다.</p>
    <p><a href="/data/proposal-demand-template.json" download>수요 자료 JSON 양식 받기</a></p>
    <label>수요 자료 JSON<input type="file" accept=".json,application/json" aria-label="수요 자료 JSON" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'demand') }}/></label>
    <label>역세권 반경 가정 (m)<input type="number" aria-label="역세권 반경 가정" min="100" max="3000" value={radius} onChange={e => setRadius(e.target.value)}/></label>
    {demandFile && <p>{demandFile.dataset.year}년 {DEMAND_METRICS[demandFile.dataset.metric]} · {demandFile.dataset.unit} · {demandFile.dataset.points.length}개 지점</p>}
    <button type="button" className="modal-primary" disabled={!demandFile || busy} onClick={applyDemand}>수요 비교 자료 적용</button>
    <p className="small-note">역 주변 범위는 자료 지점과 역 사이의 직선거리로 정합니다. 걷는 길, 열차 운행, 요금, 경사는 반영하지 않습니다. 공사비는 직접 입력한 단가로만 비교합니다.</p>
  </Modal>
}
