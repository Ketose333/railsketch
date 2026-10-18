import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { Baseline } from '../lib/baseline'
import type { Scenario, ScenarioRoute } from '../types'
import { compareDemand, compareProposal, DEMAND_METRICS } from '../lib/proposalPlanning'

export default function PlanningReview({ route, scenario, baseline, onSuggestStations }: { route: ScenarioRoute; scenario: Scenario; baseline: Baseline; onSuggestStations?: (settings: { maxStations: number; minSpacingMetres: number }) => void }) {
  const [maxStations, setMaxStations] = useState('8'), [spacing, setSpacing] = useState('800')
  const comparison = useMemo(() => compareProposal(route), [route.geometry, route.proposalReference])
  const demand = useMemo(() => scenario.demandStudy ? compareDemand(scenario.routes, scenario.demandStudy, baseline) : null, [scenario, baseline])
  const reference = route.proposalReference, study = scenario.demandStudy
  if (!reference && !study) return null
  return <section className="planning-review" aria-label="제안 근거와 수요 비교">
    {reference && comparison && <><h3>원 제안과 설계안</h3><p className="small-note">{comparison.changed ? '원 제안에서 편집한 설계안' : '가져온 원 제안 선형'}</p><dl>
      <dt>기준 계획</dt><dd><a href={reference.planSource.url} target="_blank" rel="noopener noreferrer">{reference.name}</a></dd>
      <dt>선형 원천</dt><dd><a href={reference.alignmentSource.url} target="_blank" rel="noopener noreferrer">{reference.alignmentSource.name}</a></dd>
      <dt>자료 기준일</dt><dd>{reference.alignmentSource.date ?? '미확인'}</dd>
      <dt>품질·정밀도</dt><dd>{({ surveyed: '측량·설계 좌표', digitized: '좌표화 자료', schematic: '개략·분석용' })[reference.alignmentSource.quality]} · {reference.alignmentSource.accuracyMetres === null ? '정밀도 미확인' : `${reference.alignmentSource.accuracyMetres}m`}</dd>
      <dt>원 제안 / 설계 길이</dt><dd>{(comparison.referenceLengthMetres / 1000).toFixed(3)} / {(comparison.designLengthMetres / 1000).toFixed(3)} km</dd>
      <dt>기록점 기준 최대 편차</dt><dd>{comparison.maxVertexDeviationMetres === null ? comparison.comparisonLimited ? '계산 상한 초과: 좌표 자료를 분할해 주세요.' : '선형 부족' : `${comparison.maxVertexDeviationMetres.toFixed(1)}m`}</dd>
    </dl><p className="small-note">회색 점선은 원 제안 선형입니다. 원 제안의 좌표와 파일 해시는 JSON에 보존됩니다. 편차는 양쪽 기록점의 최근접 거리이며 곡선 사이 전체 최대 편차나 측량 정확도를 의미하지 않습니다.</p></>}
    {study && demand && <><h3>신설 역세권 자료 비교</h3><p className="small-note"><a href={study.dataset.sourceUrl} target="_blank" rel="noopener noreferrer">{study.dataset.sourceName}</a> · {study.dataset.year}년 {DEMAND_METRICS[study.dataset.metric]} · {study.dataset.unit} · 반경 가정 {study.catchmentMetres}m</p>
      <table><thead><tr><th>설계안</th><th>역세권 내 알려진 값의 합</th><th>확인된 역세권 밖 자료 합</th></tr></thead><tbody>{demand.map(row => <tr key={row.routeId}><td>{row.routeName}<small> · 선 위 역 {row.stationCount}개 · {row.complete ? '제공 범위 내' : '부분 자료'}</small></td><td>{row.calculationLimited ? '계산 상한 초과: 자료를 분할해 주세요.' : row.stationCount ? row.coveredPoints ? row.coveredValue.toLocaleString('ko-KR') : '자료 지점 없음' : '역 배치 필요'}{row.unknownPoints > 0 && <small> · 미확인 {row.unknownPoints}점</small>}</td><td>{row.calculationLimited ? '—' : row.stationCount && row.coveredPoints ? row.newlyCoveredValue === null ? '기준망 범위·자료 부족' : row.newlyCoveredValue.toLocaleString('ko-KR') : '—'}</td></tr>)}</tbody></table>
      <p className="small-note">자료 지점은 역세권 중복 없이 한 번씩 셉니다. 미공개·미관측 값은 0으로 바꾸지 않습니다. 기존 역세권은 현재 기준망의 운영 노선 역만 사용하며 기준망 누락·표시 좌표의 영향을 받습니다. 지점과 역 사이의 직선거리이며 실제 보행 접근성이나 승차 수요 예측이 아닙니다.</p>
      {reference && <><label className="field-label">최대 추가 정차역 수<input type="number" aria-label="최대 추가 정차역 수" min="1" max="20" value={maxStations} onChange={e => setMaxStations(e.target.value)}/></label><label className="field-label">최소 역간 거리 가정 (m)<input type="number" aria-label="최소 역간 거리 가정" min="100" max="5000" value={spacing} onChange={e => setSpacing(e.target.value)}/></label><button type="button" className="panel-action" disabled={!onSuggestStations} onClick={() => onSuggestStations?.({ maxStations: Number(maxStations), minSpacingMetres: Number(spacing) })}>수요 기반 정차역 후보 추가</button><p className="small-note">현재 제안 선형 위에서 기존 운영역 역세권 밖의 알려진 값을 순차적으로 많이 포함하는 위치를 제안합니다. 반경·역간 거리는 사용자 가정이며 실제 역 입지·부지 확보·종단 설계와 최적해는 별도 검토해야 합니다.</p></>}
    </>}
    {!!route.stationProposalRuns?.length && <details className="panel-disclosure"><summary><span>정차역 후보 생성 이력</span><ChevronDown className="disclosure-chevron" size={14} aria-hidden="true"/></summary>{route.stationProposalRuns.map((run, i) => <p className="small-note" key={i}>{run.createdAt} · {run.source.name} {run.source.year}년 · 추가 {run.addedStationIds.length}역 · 반경 {run.settings.catchmentMetres}m · 최소 역간 {run.settings.minSpacingMetres}m</p>)}</details>}
  </section>
}
