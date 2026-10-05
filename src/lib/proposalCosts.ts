import type { LineGeometry, ScenarioRoute } from '../types'
import { isCoordinate, routeAlignment, sampleAlignmentSegments } from './alignment'
import { polylineLength } from './stationAlong'

export type SectionKind = 'new' | 'reuse' | 'unknown'
export type UnitCost = { low: number; high: number }
export type RouteCostStudy = { schemaVersion: 1; basisGeometry: LineGeometry; sectionKinds: SectionKind[]; baseYear: number; sourceName: string; sourceUrl: string | null; newUnitCost: UnitCost | null; reuseUnitCost: UnitCost | null }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const fail = (): never => { throw Error('공사비 근거·기준연도·구간 분류·단가 범위를 확인해 주세요. 단가는 0보다 큰 원/km 값이어야 합니다.') }
function unitCost(value: unknown): UnitCost | null {
  if (value === null) return null
  if (!object(value) || typeof value.low !== 'number' || typeof value.high !== 'number' || !Number.isFinite(value.low) || !Number.isFinite(value.high) || value.low <= 0 || value.high < value.low || value.high > 1e15) return fail()
  return { low: value.low, high: value.high }
}
export function parseRouteCostStudy(value: unknown): RouteCostStudy {
  if (!object(value) || value.schemaVersion !== 1 || !object(value.basisGeometry) || value.basisGeometry.type !== 'LineString' || !Array.isArray(value.basisGeometry.coordinates) || value.basisGeometry.coordinates.length < 2 || value.basisGeometry.coordinates.length > 2000 || !value.basisGeometry.coordinates.every(isCoordinate) || !Array.isArray(value.sectionKinds) || value.sectionKinds.length < 1 || value.sectionKinds.length > 1999 || !value.sectionKinds.every(k => ['new', 'reuse', 'unknown'].includes(k)) || !Number.isInteger(value.baseYear) || (value.baseYear as number) < 1900 || (value.baseYear as number) > 2200 || typeof value.sourceName !== 'string' || !value.sourceName.trim() || value.sourceName.length > 500) return fail()
  if (value.sourceUrl !== null) {
    if (typeof value.sourceUrl !== 'string' || value.sourceUrl.length > 2000) return fail()
    try { const u = new URL(value.sourceUrl); if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return fail() } catch { return fail() }
  }
  return { schemaVersion: 1, basisGeometry: { type: 'LineString', coordinates: value.basisGeometry.coordinates.map(p => [...p]) }, sectionKinds: [...value.sectionKinds] as SectionKind[], baseYear: value.baseYear as number, sourceName: value.sourceName, sourceUrl: value.sourceUrl as string | null, newUnitCost: unitCost(value.newUnitCost), reuseUnitCost: unitCost(value.reuseUnitCost) }
}

/** Source-backed or explicitly assumed unit-cost comparison, without inferred track reuse. */
export function estimateProposalCost(route: ScenarioRoute, study: RouteCostStudy) {
  const checked = parseRouteCostStudy(study)
  const lengths = sampleAlignmentSegments(routeAlignment(route)).map(polylineLength)
  const stale = JSON.stringify(route.geometry) !== JSON.stringify(checked.basisGeometry) || lengths.length !== checked.sectionKinds.length
  let newMetres = 0, reuseMetres = 0, unknownMetres = 0, low = 0, high = 0, complete = !stale
  lengths.forEach((length, i) => {
    // A stale classification has no authority for the edited alignment.
    const kind = stale ? 'unknown' : checked.sectionKinds[i]
    if (kind === 'new') newMetres += length
    else if (kind === 'reuse') reuseMetres += length
    else { unknownMetres += length; complete = false; return }
    const cost = kind === 'new' ? checked.newUnitCost : checked.reuseUnitCost
    if (!cost) { complete = false; return }
    low += length / 1000 * cost.low; high += length / 1000 * cost.high
  })
  return { stale, newMetres, reuseMetres, unknownMetres, low: complete ? low : null, high: complete ? high : null }
}
