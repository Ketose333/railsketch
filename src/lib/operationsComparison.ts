import type { Scenario } from '../types'
import { analyzeOperations, analyzeSnapshot, parseOperationsStudy, profileIsStale, profileLabel, profileStopIds, serviceKey, type AnalysisResult, type JourneyResult, type OperationProfile, type OperationsStudy, type StudyJourney } from './operationsAnalysis'

type ComponentKey = 'accessMinutes' | 'waitMinutes' | 'inVehicleMinutes' | 'transferMinutes' | 'egressMinutes'
export type JourneyChange = { status: 'faster' | 'slower' | 'same' | 'unavailable'; deltaMinutes: number | null; components: { key: ComponentKey; label: string; deltaMinutes: number }[]; explanation: string }
export type JourneyComparison = { journey: StudyJourney; comparisons: { label: string; result: AnalysisResult; change: JourneyChange }[] }

const COMPONENTS: readonly [ComponentKey, string][] = [['accessMinutes', '접근'], ['waitMinutes', '대기'], ['inVehicleMinutes', '차내'], ['transferMinutes', '환승 보행'], ['egressMinutes', '이탈']]
const EPSILON = 1e-8
const normalized = (value: number) => Math.abs(value) < EPSILON ? 0 : value
const minutes = (value: number) => Math.abs(value).toLocaleString('ko-KR', { maximumFractionDigits: 3 })
const duration = (value: number) => value !== 0 && Math.abs(value) < .001 ? '0.001분 미만' : `${minutes(value)}분`

/** Deltas always mean current minus baseline. Explanations describe time components, not causality or demand. */
export function explainJourneyChange(base: JourneyResult | null, current: JourneyResult | null): JourneyChange {
  if (!base || !current) return { status: 'unavailable', deltaMinutes: null, components: [], explanation: '기준안과 비교안의 통행 시간을 모두 계산할 수 있어야 차이를 표시합니다.' }
  const components = COMPONENTS.map(([key, label]) => ({ key, label, deltaMinutes: normalized(current[key] - base[key]) }))
  const deltaMinutes = normalized(current.totalMinutes - base.totalMinutes)
  const status = deltaMinutes < 0 ? 'faster' : deltaMinutes > 0 ? 'slower' : 'same'
  const total = status === 'same' ? '총 통행 시간 변화 없음' : `총 ${duration(deltaMinutes)} ${status === 'faster' ? '단축' : '증가'}`
  const changed = components.filter(component => component.deltaMinutes !== 0).map(component => `${component.label} ${duration(component.deltaMinutes)} ${component.deltaMinutes < 0 ? '감소' : '증가'}`)
  return { status, deltaMinutes, components, explanation: changed.length ? `${total}. ${changed.join(', ')}.` : `${total}.` }
}

/** Questions use identical current evaluation conditions for every frozen/current alternative. */
export function compareOperationJourneys(scenario: Scenario, study: OperationsStudy): JourneyComparison[] {
  const priority = (label: string) => label === '기준안' ? 0 : label === '대안 A' ? 1 : 2
  const snapshots = [...study.snapshots].sort((a, b) => priority(a.label) - priority(b.label))
  return (study.journeys ?? []).map(journey => {
    const results = [...snapshots.map(snapshot => ({ label: snapshot.label, result: snapshot.dataVersion === scenario.dataVersion ? analyzeSnapshot(snapshot, study.conditions, journey.origin, journey.destination) : { issues: ['기준망 자료 버전이 달라 비교할 수 없습니다.'], routes: [], journey: null } })), { label: '현재안 B', result: analyzeOperations(scenario.routes, study, journey.origin, journey.destination) }]
    const base = results.find(result => result.label === '기준안')?.result.journey ?? null
    return { journey, comparisons: results.map(column => ({ ...column, change: explainJourneyChange(base, column.result.journey) })) }
  })
}

const shortName = (name: string) => name.length > 40 ? `${name.slice(0, 39)}…` : name
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
function stopNames(profile: OperationProfile, ids: string[]): string {
  const names = new Map(profile.basis.stations.map(station => [station.id, station.name || station.id]))
  return ids.slice(0, 4).map(id => shortName(names.get(id) ?? id)).join(', ') + (ids.length > 4 ? ` 외 ${ids.length - 4}개 역` : '')
}

/** Lists declared input changes; it never attributes a result delta to any one change. */
export function describeOperationChanges(scenario: Scenario, study: OperationsStudy): string[] {
  let parsed: OperationsStudy
  try { parsed = parseOperationsStudy(study) } catch { return [] }
  const baselines = parsed.snapshots.filter(snapshot => snapshot.label === '기준안')
  if (baselines.length !== 1 || baselines[0].dataVersion !== scenario.dataVersion) return []
  const baseline = baselines[0]
  const routes = new Map(scenario.routes.map(route => [route.id, route]))
  if (parsed.profiles.some(profile => { const route = routes.get(profile.routeId); return !route || profileIsStale(profile, route) })) return []
  const before = new Map(baseline.profiles.map(profile => [serviceKey(profile), profile]))
  const after = new Map(parsed.profiles.map(profile => [serviceKey(profile), profile]))
  const changes: string[] = []
  for (const [key, current] of after) {
    const previous = before.get(key)
    const label = `${shortName(routes.get(current.routeId)!.name)} ${shortName(profileLabel(current))}`
    if (!previous) {
      changes.push(`${label} 계통 추가 (배차 ${minutes(current.headwaySeconds / 60)}분, ${profileStopIds(current).length}개 역 정차)`)
      continue
    }
    if (previous.headwaySeconds !== current.headwaySeconds) changes.push(`${label} 배차 ${minutes(previous.headwaySeconds / 60)}분 → ${minutes(current.headwaySeconds / 60)}분`)
    const previousStops = profileStopIds(previous), currentStops = profileStopIds(current)
    if (JSON.stringify(previousStops) !== JSON.stringify(currentStops)) {
      const previousIds = new Set(previousStops), currentIds = new Set(currentStops)
      const added = currentStops.filter(id => !previousIds.has(id)), removed = previousStops.filter(id => !currentIds.has(id))
      const details = [added.length ? `추가: ${stopNames(current, added)}` : '', removed.length ? `통과로 변경: ${stopNames(previous, removed)}` : ''].filter(Boolean)
      changes.push(`${label} 정차역 ${details.length ? details.join('; ') : '순서 변경'}`)
    }
    const numeric: readonly [keyof Pick<OperationProfile, 'dwellSeconds' | 'turnaroundStartSeconds' | 'turnaroundEndSeconds' | 'capacityPerTrain'>, string, string][] = [['dwellSeconds', '정차시간', '초'], ['turnaroundStartSeconds', '시점 회차', '초'], ['turnaroundEndSeconds', '종점 회차', '초'], ['capacityPerTrain', '편성 정원', '명']]
    for (const [field, name, unit] of numeric) if (previous[field] !== current[field]) changes.push(`${label} ${name} ${minutes(previous[field])}${unit} → ${minutes(current[field])}${unit}`)
    if (previous.serviceStartMinutes !== current.serviceStartMinutes || previous.serviceEndMinutes !== current.serviceEndMinutes) changes.push(`${label} 운행 시간 ${clock(previous.serviceStartMinutes)}~${clock(previous.serviceEndMinutes)} → ${clock(current.serviceStartMinutes)}~${clock(current.serviceEndMinutes)}`)
    let segmentChanges = 0
    for (let index = 0; index < Math.max(previous.segments.length, current.segments.length); index++) if (JSON.stringify(previous.segments[index]) !== JSON.stringify(current.segments[index])) segmentChanges++
    if (segmentChanges) changes.push(`${label} 역간 주행시간 변경 (${segmentChanges}개 구간)`)
    if (JSON.stringify(previous.evidence) !== JSON.stringify(current.evidence)) changes.push(`${label} 운행 근거 변경`)
  }
  for (const [key, previous] of before) if (!after.has(key)) changes.push(`${shortName(baseline.routeNames[previous.routeId] ?? previous.routeId)} ${shortName(profileLabel(previous))} 계통 삭제`)
  return changes
}
