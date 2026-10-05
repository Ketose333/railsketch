import { useEffect, useRef, useState } from 'react'
import type { Baseline } from '../lib/baseline'
import type { LineGeometry, Scenario } from '../types'
import { appendProposal, DEMAND_METRICS, parseDemandDataset, parseDemandStudy, parseProposalGeometry, readPlanningFile, referenceForLine, type DemandDataset, type ProposalReference } from '../lib/proposalPlanning'
import { parseScenario } from '../lib/scenario'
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
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal proposal-dialog" role="dialog" aria-modal="true" aria-label="제안 노선 설계 자료" onMouseDown={e => e.stopPropagation()}>
    <div className="modal-header"><h2>제안 노선 설계 자료</h2><button type="button" aria-label="닫기" onClick={onClose}>닫기</button></div>
    <p>실제 제안의 선형을 가져와 설계안을 시작합니다. 원 제안의 형상·출처·정밀도는 작업 파일에 보존됩니다.</p>
    <label>기준 계획 노선<select aria-label="기준 계획 노선" value={lineId} onChange={e => setLineId(e.target.value)}><option value="">노선 선택</option>{lines.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
    {line && <div className="proposal-source"><a href={line.sourceUrl} target="_blank" rel="noopener noreferrer">{line.sourceName} 계획 자료</a><p>{line.note}</p><p>현재 원장에는 이 계획의 정확한 좌표 선형이 없습니다. 원 자료의 좌표 파일을 별도로 가져오세요.</p></div>}
    <label>제안 선형 GeoJSON<input key={lineId} type="file" accept=".json,.geojson,application/json" aria-label="제안 선형 GeoJSON" disabled={!line || busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'geometry') }}/></label>
    <p className="small-note">WGS84 경위도 좌표의 단일 LineString 또는 Feature, 최대 2MiB·2000점. 투영 좌표는 GIS에서 EPSG:4326으로 변환한 뒤 가져오세요.</p>
    <label>선형 원천 기관<input aria-label="선형 원천 기관" maxLength={500} value={sourceName} onChange={e => setSourceName(e.target.value)}/></label>
    <label>선형 원천 URL<input aria-label="선형 원천 URL" type="url" maxLength={2000} value={sourceUrl} onChange={e => setSourceUrl(e.target.value)}/></label>
    <label>선형 자료 기준일<input aria-label="선형 자료 기준일" type="date" value={sourceDate} onChange={e => setSourceDate(e.target.value)}/></label>
    <label>선형 품질<select aria-label="선형 품질" value={quality} onChange={e => setQuality(e.target.value as typeof quality)}><option value="schematic">개략·분석용</option><option value="digitized">원 자료에서 좌표화</option><option value="surveyed">측량·설계 좌표</option></select></label>
    <label>원천 정밀도 (m, 미확인 시 비움)<input aria-label="원천 정밀도" type="number" min="0.001" max="100000" value={accuracy} onChange={e => setAccuracy(e.target.value)}/></label>
    <label>자료 이용 조건 또는 사용 승인 근거<input aria-label="자료 이용 조건" maxLength={1000} value={usageTerms} onChange={e => setUsageTerms(e.target.value)}/></label>
    {geometryFile && <p>{geometryFile.geometry.coordinates.length}개 좌표 확인. 출처와 품질은 제공자가 기록한 정보이며 자료 내용과의 일치는 별도 검토해야 합니다.</p>}
    <button type="button" disabled={!geometryFile || !line || busy} onClick={applyFile}>제안 선형으로 설계안 추가</button>
    <hr/>
    <h3>수요 근거로 대안 비교</h3><p>인구·종사자·관측 통행·상대 지표를 별도 자료로 가져옵니다. 신설 역세권의 자료 합계를 비교하며 예상 승객 수를 생성하지 않습니다.</p>
    <p><a href="/data/proposal-demand-template.json" download>수요 자료 JSON 양식 받기</a></p>
    <label>수요 자료 JSON<input type="file" accept=".json,application/json" aria-label="수요 자료 JSON" disabled={busy} onChange={e => { const file = e.target.files?.[0]; if (file) void readFile(file, 'demand') }}/></label>
    <label>역세권 반경 가정 (m)<input type="number" aria-label="역세권 반경 가정" min="100" max="3000" value={radius} onChange={e => setRadius(e.target.value)}/></label>
    {demandFile && <p>{demandFile.dataset.year}년 {DEMAND_METRICS[demandFile.dataset.metric]} · {demandFile.dataset.unit} · {demandFile.dataset.points.length}개 지점</p>}
    <button type="button" disabled={!demandFile || busy} onClick={applyDemand}>수요 비교 자료 적용</button>
    <p className="small-note">격자 중심점과 역 사이의 직선거리 비교입니다. 보행망·O/D 경로 배분·열차 운행·운임·종단 구배는 현재 계산에 포함되지 않습니다. 공사비는 별도로 입력한 단가 가정으로 비교합니다.</p>
    {busy && <p role="status">자료를 확인하고 있습니다.</p>}{error && <p role="alert">{error}</p>}
  </section></div>
}
