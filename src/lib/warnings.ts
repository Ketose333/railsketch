import type { Coordinate, Obstacle, Scenario, ScenarioRoute, TrackSegment, Warning } from '../types'
import { routeAlignment } from './alignment'
import { isBelowMinRadius, routeMinCurveRadius, segmentMinRadius } from './roadCurve'
import { OBSTACLE_KINDS, OBSTACLE_LABEL, segmentTileKeys, tileCenter, type ObstacleSnapshot } from './obstacleTiles'
import { coverageContains, coverageContainsSegment, type CoverageExtent } from './coverageScope'

function metres(a: Coordinate, b: Coordinate): [number, number] {
  const latitude = ((a[1] + b[1]) / 2) * Math.PI / 180
  return [(b[0] - a[0]) * 111320 * Math.cos(latitude), (b[1] - a[1]) * 111320]
}

function turnDegrees(a: Coordinate, b: Coordinate, c: Coordinate): number {
  const u = metres(b, a)
  const v = metres(b, c)
  const product = u[0] * v[0] + u[1] * v[1]
  const size = Math.hypot(...u) * Math.hypot(...v)
  return size ? Math.acos(Math.max(-1, Math.min(1, product / size))) * 180 / Math.PI : 180
}

function intersection(a: Coordinate, b: Coordinate, c: Coordinate, d: Coordinate): Coordinate | null {
  const cross = (x: Coordinate, y: Coordinate) => x[0] * y[1] - x[1] * y[0]
  const r: Coordinate = [b[0] - a[0], b[1] - a[1]]
  const s: Coordinate = [d[0] - c[0], d[1] - c[1]]
  const denominator = cross(r, s)
  if (Math.abs(denominator) < 1e-14) return null
  const diff: Coordinate = [c[0] - a[0], c[1] - a[1]]
  const t = cross(diff, s) / denominator
  const u = cross(diff, r) / denominator
  const epsilon = 1e-8
  if (t < -epsilon || t > 1 + epsilon || u < -epsilon || u > 1 + epsilon) return null
  const firstEndpoint = t <= epsilon || t >= 1 - epsilon
  const secondEndpoint = u <= epsilon || u >= 1 - epsilon
  if (firstEndpoint && secondEndpoint) return null
  return [a[0] + t * r[0], a[1] + t * r[1]]
}

function pointInRing(point: Coordinate, ring: Coordinate[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j]
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside
  }
  return inside
}

function pointInPolygon(point: Coordinate, rings: Coordinate[][]): boolean {
  return rings.length > 0 && pointInRing(point, rings[0]) && !rings.slice(1).some(ring => pointInRing(point, ring))
}

type Bounds = [number, number, number, number]
type Shape = Obstacle | TrackSegment
const boundsCache = new WeakMap<Shape, Bounds>()
const CELL_SIZE = 0.002
const CELL_GRID = { tileSize: CELL_SIZE, origin: [0, 0] as Coordinate }
/** 목록에 보여 줄 경고 상한과, 이 개수를 넘으면 더 이상 세지 않는 검사 상한(메인 스레드 보호). */
export const MAX_SHOWN = 50
export const MAX_SCAN = 500

/** 균일 격자 인덱스. 선형은 구간별로, 면은 외곽 상자로 셀에 넣고 너무 넓은 도형은 large 로 둔다. */
type Grid<T extends Shape> = { cells: Map<string, T[]>; large: T[]; order: Map<T, number> }
const gridCache = new WeakMap<Shape[], Grid<Shape>>()

function buildGrid<T extends Shape>(items: T[]): Grid<T> {
  const cached = gridCache.get(items)
  if (cached) return cached as unknown as Grid<T>
  const cells = new Map<string, T[]>()
  const large: T[] = []
  const order = new Map<T, number>()
  items.forEach((item, position) => {
    order.set(item, position)
    const keys = new Set<string>()
    let wide = false
    const geometry = item.geometry
    if (geometry.type === 'LineString') {
      for (let i = 1; i < geometry.coordinates.length && keys.size <= 400; i++) for (const key of segmentTileKeys(CELL_GRID, geometry.coordinates[i - 1], geometry.coordinates[i])) keys.add(key)
    } else {
      const box = shapeBounds(item)
      const minX = Math.floor(box[0] / CELL_SIZE), maxX = Math.floor(box[2] / CELL_SIZE), minY = Math.floor(box[1] / CELL_SIZE), maxY = Math.floor(box[3] / CELL_SIZE)
      if ((maxX - minX + 1) * (maxY - minY + 1) <= 400) { for (let x = minX; x <= maxX; x++) for (let y = minY; y <= maxY; y++) keys.add(`${x}_${y}`) }
      else wide = true
    }
    if (wide || keys.size > 400) { large.push(item); return }
    for (const key of keys) {
      const bucket = cells.get(key)
      if (bucket) bucket.push(item)
      else cells.set(key, [item])
    }
  })
  const grid = { cells, large, order }
  gridCache.set(items, grid as unknown as Grid<Shape>)
  return grid
}

/** 선분이 지나는 셀의 후보(입력 순서 유지). */
function candidates<T extends Shape>(a: Coordinate, b: Coordinate, grid: Grid<T>): T[] {
  const found = new Set<T>(grid.large)
  for (const key of segmentTileKeys(CELL_GRID, a, b)) for (const item of grid.cells.get(key) ?? []) found.add(item)
  return [...found].sort((x, y) => grid.order.get(x)! - grid.order.get(y)!)
}

function shapeBounds(item: Shape): Bounds {
  const cached = boundsCache.get(item)
  if (cached) return cached
  const geometry = item.geometry
  const points: Coordinate[] = geometry.type === 'LineString' ? geometry.coordinates : geometry.type === 'Polygon' ? geometry.coordinates.flat() : geometry.coordinates.flat(2)
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity]
  for (const point of points) {
    bounds[0] = Math.min(bounds[0], point[0]); bounds[1] = Math.min(bounds[1], point[1])
    bounds[2] = Math.max(bounds[2], point[0]); bounds[3] = Math.max(bounds[3], point[1])
  }
  boundsCache.set(item, bounds)
  return bounds
}

function overlaps(a: Coordinate, b: Coordinate, bounds: Bounds): boolean {
  return Math.min(a[0], b[0]) <= bounds[2] && Math.max(a[0], b[0]) >= bounds[0] && Math.min(a[1], b[1]) <= bounds[3] && Math.max(a[1], b[1]) >= bounds[1]
}

function hitObstacle(a: Coordinate, b: Coordinate, obstacle: Obstacle): Coordinate | null {
  const geometry = obstacle.geometry
  if (geometry.type === 'LineString') {
    for (let i = 1; i < geometry.coordinates.length; i++) {
      const hit = intersection(a, b, geometry.coordinates[i - 1], geometry.coordinates[i])
      if (hit) return hit
    }
    return null
  }
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  for (const rings of polygons) {
    if (pointInPolygon(a, rings) || pointInPolygon(b, rings)) return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    for (const ring of rings) for (let i = 1; i < ring.length; i++) {
      const hit = intersection(a, b, ring[i - 1], ring[i])
      if (hit) return hit
    }
  }
  return null
}

const insideCoverage = coverageContains

const overflow = (id: string, type: Warning['type'], label: string, count: number, stopped: boolean, evidence: string): Warning => ({ id, type, severity: type === 'sharp_turn' ? 'caution' : 'review', location: null, message: `${label} 외 ${count}건${stopped ? ' 이상' : ''}은 목록에서 생략했습니다.`, evidence })

export function getWarnings(scenario: Scenario, tracks: TrackSegment[], obstacles: ObstacleSnapshot, baselineReady: boolean, bbox?: CoverageExtent | null): Warning[] {
  const warnings: Warning[] = []
  for (const route of scenario.routes) {
    const points = route.geometry.coordinates
    const inScope = (point: Coordinate) => bbox ? insideCoverage(point, bbox) : baselineReady
    const segmentInScope = (a: Coordinate, b: Coordinate) => bbox ? coverageContainsSegment(a, b, bbox) : baselineReady
    if (bbox) {
      const outside = [...points, ...route.stations.map(station => station.coordinate)].filter(point => !insideCoverage(point, bbox))
      if (outside.length) warnings.push({ id: `outside-${route.id}`, type: 'insufficient_data', severity: 'unknown', location: outside[0], message: `검사 범위 밖의 점과 역 ${outside.length}개는 판정할 수 없습니다.`, evidence: `검사 범위 ${Array.isArray(bbox) ? `WGS84 [${bbox.join(', ')}]` : bbox.label}. 원천 추출 범위와 반경을 벗어난 선분의 교차와 방향 경고는 계산하지 않습니다.` })
      const crossing = points.slice(1).filter((b, i) => inScope(points[i]) && inScope(b) && !segmentInScope(points[i], b))
      if (crossing.length) warnings.push({ id: `outside-segments-${route.id}`, type: 'insufficient_data', severity: 'unknown', location: null, message: `원천 추출 경계를 통과하는 ${crossing.length}개 구간은 판정할 수 없습니다.`, evidence: '양 끝점이 자료 범위 안이어도 중간에 원천 경계 밖을 지나는 구간은 전체 구간의 교차와 방향 검사를 생략합니다.' })
    }
    let turns = 0
    for (let i = 1; i < points.length - 1; i++) {
      if (![points[i - 1], points[i], points[i + 1]].every(inScope)) continue
      if (!segmentInScope(points[i - 1], points[i]) || !segmentInScope(points[i], points[i + 1])) continue
      const angle = turnDegrees(points[i - 1], points[i], points[i + 1])
      if (angle >= 125) continue
      if (++turns <= MAX_SHOWN) warnings.push({ id: `turn-${route.id}-${i}`, type: 'sharp_turn', severity: 'caution', location: points[i], message: `그린 선이 약 ${Math.round(180 - angle)}° 꺾입니다. 선형을 검토해 주세요.`, evidence: '연속한 세 점의 방향 변화만 계산했습니다. 곡선반경과 시공 가능성은 판정하지 않습니다.' })
    }
    if (turns > MAX_SHOWN) warnings.push(overflow(`turn-more-${route.id}`, 'sharp_turn', '급한 꺾임', turns - MAX_SHOWN, false, '꺾임이 많아 처음 일부만 목록에 표시합니다. 선형을 다듬어 다시 확인해 주세요.'))
    // 곡선·S자 구간의 최소 곡률반경이 노선 기준보다 작으면 알린다(#114). 분기 구간도 같은 기준이다.
    const minRadius = routeMinCurveRadius(route)
    let tightCurves = 0
    for (const [key, section] of [['main', route], ...(route.branches ?? []).map(branch => [branch.id, branch] as const)] as const) {
      let alignment
      try { alignment = routeAlignment(section as ScenarioRoute) } catch { continue }
      for (let i = 0; i < alignment.controls.length; i++) {
        const curve = segmentMinRadius(alignment, i)
        if (!curve || !isBelowMinRadius(curve.radius, minRadius)) continue
        if (++tightCurves <= MAX_SHOWN) warnings.push({ id: `radius-${route.id}-${key}-${i}`, type: 'sharp_turn', severity: 'caution', location: curve.at, message: `곡선 반경이 약 ${Math.round(curve.radius).toLocaleString('ko-KR')}m로 기준 ${minRadius.toLocaleString('ko-KR')}m보다 급합니다.`, evidence: `노선 최소 곡선 반경 ${minRadius}m 기준으로 곡선·S자 구간의 곡률반경을 계산했습니다. 완화곡선·캔트·설계속도는 따지지 않습니다.` })
      }
    }
    if (tightCurves > MAX_SHOWN) warnings.push(overflow(`radius-more-${route.id}`, 'sharp_turn', '급한 곡선', tightCurves - MAX_SHOWN, false, '급한 곡선이 많아 처음 일부만 목록에 표시합니다.'))
    if (!baselineReady) continue
    const segments: { i: number; a: Coordinate; b: Coordinate }[] = []
    for (let i = 1; i < points.length; i++) if (segmentInScope(points[i - 1], points[i])) segments.push({ i, a: points[i - 1], b: points[i] })

    const trackHits: { location: Coordinate; sources: TrackSegment[] }[] = []
    const trackHitSourceIds: Set<string>[] = []
    const trackGrid = buildGrid(tracks)
    let trackStopped = false
    for (const { a, b } of segments) {
      if (trackStopped) break
      const hitCells = new Map<string, number[]>()
      const cellWidth = 25 / (111320 * Math.cos(a[1] * Math.PI / 180))
      const cellHeight = 25 / 111320
      for (const track of candidates(a, b, trackGrid)) {
        if (!overlaps(a, b, shapeBounds(track))) continue
        const coordinates = track.geometry.coordinates
        for (let j = 1; j < coordinates.length; j++) {
          const spot = intersection(a, b, coordinates[j - 1], coordinates[j])
          if (!spot) continue
          const x = Math.floor(spot[0] / cellWidth), y = Math.floor(spot[1] / cellHeight)
          let nearbyIndex = Infinity
          for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
            for (const index of hitCells.get(`${x + dx}_${y + dy}`) ?? []) {
              if (index < nearbyIndex && Math.hypot(...metres(trackHits[index].location, spot)) < 25) nearbyIndex = index
            }
          }
          const nearby = nearbyIndex < Infinity ? trackHits[nearbyIndex] : undefined
          if (nearby) {
            if (!trackHitSourceIds[nearbyIndex].has(track.id)) {
              trackHitSourceIds[nearbyIndex].add(track.id)
              nearby.sources.push(track)
            }
          }
          else {
            hitCells.set(`${x}_${y}`, [...(hitCells.get(`${x}_${y}`) ?? []), trackHits.length])
            trackHits.push({ location: spot, sources: [track] })
            trackHitSourceIds.push(new Set([track.id]))
            if (trackHits.length >= MAX_SCAN) { trackStopped = true; break }
          }
        }
        if (trackStopped) break
      }
    }
    for (const [index, hit] of trackHits.slice(0, MAX_SHOWN).entries()) {
      const source = hit.sources[0]
      const ids = hit.sources.slice(0, 5).map(item => item.osmWayId).join(', ')
      const more = hit.sources.length > 5 ? ` 외 ${hit.sources.length - 5}개` : ''
      warnings.push({ id: `cross-${route.id}-${index}`, type: 'planar_crossing', severity: 'review', location: hit.location, message: `기존 물리 선로와 평면상 교차합니다${hit.sources.length > 1 ? ` (${hit.sources.length}개 선로 조각)` : ''}.`, evidence: `${source.sourceName}(${source.sourceDate}), OSM way ${ids}${more}. 높이와 터널 정보가 없어 실제 충돌은 판정할 수 없습니다. 출처: ${source.sourceUrl}` })
    }
    if (trackHits.length > MAX_SHOWN) warnings.push(overflow(`cross-more-${route.id}`, 'planar_crossing', '선로 교차 후보', trackHits.length - MAX_SHOWN, trackStopped, '교차가 많아 처음 일부만 목록에 표시합니다. 노선을 나눠 확인해 주세요.'))

    for (const kind of OBSTACLE_KINDS) {
      const set = obstacles[kind]
      if (set?.status !== 'ready') continue
      const label = OBSTACLE_LABEL[kind]
      const { index } = set
      const perSegment = segments.map(segment => ({ ...segment, keys: segmentTileKeys(index, segment.a, segment.b) }))
      const seen = new Set<string>(), missing: string[] = [], unread: string[] = [], failed: string[] = []
      for (const { keys } of perSegment) for (const key of keys) {
        if (seen.has(key)) continue
        seen.add(key)
        const listed = index.tiles[key]
        if (!listed) { missing.push(key); continue }
        if (listed.count === 0) continue
        const entry = set.tiles.get(key)
        if (entry?.state === 'loaded') continue
        if (entry?.state === 'failed') failed.push(key)
        else unread.push(key)
      }
      const bad = [...missing, ...unread, ...failed]
      if (bad.length) warnings.push({ id: `${kind}-tiles-${route.id}`, type: 'insufficient_data', severity: 'unknown', location: tileCenter(index, bad[0]), message: kind === 'building' ? '건물 자료를 읽지 못했습니다.' : `일부 구간의 ${label} 평면 교차 여부는 판정할 수 없습니다.`, evidence: kind === 'building' ? '' : `노선이 지나는 타일 ${seen.size}개 중 자료 미수록 ${missing.length}개, 아직 읽지 못함 ${unread.length}개, 읽기 실패 ${failed.length}개. 해당 타일 구간의 ${label} 교차는 검사하지 않았습니다(예: ${bad.slice(0, 3).join(', ')}, 타일 키 x_y).${failed.length ? ' 실패한 타일은 「다시 불러오기」로 재시도할 수 있습니다.' : ''}` })
      const reported = new Set<string>()
      const hits: Warning[] = []
      let count = 0, stopped = false
      for (const { i, a, b, keys } of perSegment) {
        if (stopped) break
        for (const key of keys) {
          const entry = set.tiles.get(key)
          if (entry?.state !== 'loaded' || !entry.items.length) continue
          for (const obstacle of candidates(a, b, buildGrid(entry.items))) {
            if (reported.has(obstacle.id) || !overlaps(a, b, shapeBounds(obstacle))) continue
            const spot = hitObstacle(a, b, obstacle)
            if (!spot) continue
            reported.add(obstacle.id)
            if (++count <= MAX_SHOWN) hits.push({ id: `obstacle-${route.id}-${i}-${obstacle.id}`, type: 'planar_crossing', severity: 'review', location: spot, message: `${label}과 평면상 교차하거나 겹칩니다.`, evidence: `${index.sourceName}(${index.sourceDate ?? '원문 날짜 미표기'}). 수직 위치가 없어 실제 간섭은 판정할 수 없습니다. 출처: ${index.sourceUrl}` })
            if (count >= MAX_SCAN) { stopped = true; break }
          }
          if (stopped) break
        }
      }
      warnings.push(...hits)
      if (count > MAX_SHOWN) warnings.push(overflow(`obstacle-more-${route.id}-${kind}`, 'planar_crossing', `${label} 교차 후보`, count - MAX_SHOWN, stopped, '후보가 많아 처음 일부만 목록에 표시합니다. 노선을 나눠 확인해 주세요.'))
    }
  }
  if (!bbox && !baselineReady) warnings.push({ id: 'coverage-unavailable', type: 'insufficient_data', severity: 'unknown', location: null, message: '검사 범위를 확인할 수 없습니다.', evidence: 'coverage.json을 불러오지 못해 위치별 경고의 적용 범위를 판정할 수 없습니다.' })
  if (!baselineReady || tracks.length === 0) {
    warnings.push({ id: 'baseline-unavailable', type: 'insufficient_data', severity: 'unknown', location: null, message: '기존 선로 교차 여부는 판정할 수 없습니다.', evidence: '선형 자료를 읽지 못했거나 현재 데이터에 포함되지 않았습니다.' })
  }
  for (const kind of OBSTACLE_KINDS) {
    const set = obstacles[kind]
    if (baselineReady && set?.status === 'ready') continue
    const label = OBSTACLE_LABEL[kind]
    const reason = !baselineReady ? '기준망 자료를 읽지 못해 판정할 수 없습니다.' : set?.status === 'error' ? set.message : set?.status === 'loading' ? `${label} 자료를 불러오는 중입니다.` : `${label} 자료 목록을 확인하지 못했습니다.`
    warnings.push({ id: `${kind === 'building' ? 'buildings' : 'waterways'}-unavailable`, type: 'insufficient_data', severity: 'unknown', location: null, message: kind === 'building' ? '건물 자료를 읽지 못했습니다.' : `${label} 평면 교차 여부는 판정할 수 없습니다.`, evidence: kind === 'building' ? '' : reason })
  }
  warnings.push({ id: 'underground-unavailable', type: 'insufficient_data', severity: 'unknown', location: null, message: '매설물 위치와 깊이 자료가 없습니다.', evidence: '' })
  return warnings
}
