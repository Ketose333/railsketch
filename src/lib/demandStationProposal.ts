import type { ScenarioRoute, ScenarioStation, StationAlong } from '../types'
import type { Baseline } from './baseline'
import { routeAlignment, sampleAlignmentSegments } from './alignment'
import { parseDemandStudy, type DemandStudy } from './proposalPlanning'
import { coverageContains } from './coverageScope'
import { isAlongInRange, planarDistance, polylineLength, projectToSegments, sortStations } from './stationAlong'

export const MAX_STATION_PROPOSAL_WORK = 8_000_000

/** Select source-point projections on the supplied alignment; values represent coverage, not predicted passengers. */
export function suggestDemandStations(route: ScenarioRoute, study: DemandStudy, baseline: Baseline, settings: { maxStations: number; minSpacingMetres: number }): { route: ScenarioRoute; addedStationIds: string[]; coveredValue: number } {
  if (!route.proposalReference) throw Error('실제 제안 노선의 선형 근거가 필요합니다.')
  if (!baseline.coverage || baseline.error) throw Error('기준망 자료가 부족하여 기존 운영 역세권을 비교할 수 없습니다. 기준망을 불러온 뒤 다시 시도해 주세요.')
  if (!Number.isInteger(settings.maxStations) || settings.maxStations < 1 || settings.maxStations > 20 || !Number.isFinite(settings.minSpacingMetres) || settings.minSpacingMetres < 100 || settings.minSpacingMetres > 5000) throw Error('후보 역 수는 1~20개, 최소 역간 거리는 100~5000m여야 합니다.')
  const checked = parseDemandStudy(study), radius = checked.catchmentMetres
  if (route.stations.length >= 500) throw Error('노선의 정차역은 최대 500개입니다.')
  const segments = sampleAlignmentSegments(routeAlignment(route))
  const lengths = segments.map(polylineLength), offsets: number[] = []
  let total = 0
  for (const length of lengths) { offsets.push(total); total += length }
  if (!Number.isFinite(total) || total <= 0) throw Error('후보 역을 배치할 유효한 제안 선형이 없습니다.')
  const position = (along: StationAlong) => offsets[along.segment] + lengths[along.segment] * along.t
  const bound = route.stations.filter(s => s.along && isAlongInRange(s.along, segments.length))
  const operating = new Set(baseline.lines.filter(l => l.status === 'operating').map(l => l.id))
  const existing = baseline.stations.filter(s => s.coordinate && s.lineIds.some(id => operating.has(id))).map(s => s.coordinate!)
  const positive = checked.dataset.points.filter(p => p.value !== null && p.value > 0)
  const edges = segments.reduce((sum, s) => sum + Math.max(0, s.length - 1), 0)
  // Includes baseline coverage, projection, candidate coverage and greedy spacing work.
  const work = positive.length * (existing.length + bound.length + edges + 2 * positive.length + settings.maxStations * (bound.length + settings.maxStations))
  if (work > MAX_STATION_PROPOSAL_WORK) throw Error('수요 후보 계산량 상한을 넘었습니다. 분석 지역이나 수요 점 자료를 나눠 주세요.')
  const servedStations = [...existing, ...bound.map(s => s.coordinate)]
  const points = positive.filter(p => !servedStations.some(s => planarDistance(p.coordinate, s) <= radius))
  const candidates = points.flatMap(p => {
    const projected = projectToSegments(segments, p.coordinate)
    return projected && projected.distance <= radius && coverageContains(projected.coordinate, baseline.coverage!, radius) ? [{ ...projected, position: position(projected.along), covered: [] as number[], remaining: 0, score: 0 }] : []
  })
  const memberships = points.map(() => [] as number[])
  candidates.forEach((candidate, c) => {
    points.forEach((p, i) => {
      if (planarDistance(candidate.coordinate, p.coordinate) <= radius) {
        candidate.covered.push(i); candidate.remaining++; candidate.score += p.value!; memberships[i].push(c)
      }
    })
  })
  const used = new Set<number>(), occupied = bound.map(s => position(s.along!)), added: ScenarioStation[] = []
  let coveredValue = 0
  const maximum = Math.min(settings.maxStations, 500 - route.stations.length)
  for (let count = 0; count < maximum; count++) {
    let best = -1
    candidates.forEach((candidate, i) => {
      if (candidate.score > 0 && candidate.remaining > 0 && occupied.every(at => Math.abs(at - candidate.position) >= settings.minSpacingMetres) && (best < 0 || candidate.score > candidates[best].score)) best = i
    })
    if (best < 0) break
    const chosen = candidates[best]
    added.push({ id: crypto.randomUUID(), name: `수요 후보 ${added.length + 1}`, coordinate: [...chosen.coordinate], along: { ...chosen.along } })
    occupied.push(chosen.position)
    for (const i of chosen.covered) {
      if (used.has(i)) continue
      used.add(i); coveredValue += points[i].value!
      for (const c of memberships[i]) { candidates[c].score -= points[i].value!; candidates[c].remaining-- }
    }
    chosen.score = 0
  }
  return { route: { ...structuredClone(route), stations: sortStations([...structuredClone(route.stations), ...added]) }, addedStationIds: added.map(s => s.id), coveredValue }
}
