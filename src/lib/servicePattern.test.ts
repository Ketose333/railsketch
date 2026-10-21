// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { ScenarioRoute } from '../types'
import { routeBasis, type OperationProfile } from './operationsAnalysis'
import { cardLayout, SITE_NAME, SITE_URL } from './routeImage'
import { SvgScene } from './svgScene'
import { drawServicePatternCard, servicePatternLayout, servicePatternTexts } from './servicePattern'

const route = (count = 4): ScenarioRoute => ({ id: 'r', name: '도심선', color: '#0054a6', geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37]] }, stations: Array.from({ length: count }, (_, i) => ({ id: `s${i}`, name: `정거장 ${i + 1}`, coordinate: [127 + i * .001, 37] as [number, number], along: { segment: 0, t: i / (count - 1) } })) })
type Service = OperationProfile & { serviceId?: string; serviceName?: string; serviceKind?: 'local' | 'express'; stopStationIds?: string[] }
const profile = (r: ScenarioRoute, express = false): Service => {
  const ids = express ? [r.stations[0].id, r.stations.at(-1)!.id] : r.stations.map(station => station.id)
  return { routeId: r.id, basis: routeBasis(r), serviceId: express ? 'express' : 'local', serviceName: express ? '도심 급행' : '도심 일반', serviceKind: express ? 'express' : 'local', stopStationIds: ids, headwaySeconds: 600, dwellSeconds: 30, turnaroundStartSeconds: 120, turnaroundEndSeconds: 120, capacityPerTrain: 500, serviceStartMinutes: 300, serviceEndMinutes: 1500, segments: r.stations.slice(1).map((station, i) => ({ fromStationId: r.stations[i].id, toStationId: station.id, forwardSeconds: 120, reverseSeconds: 120 })), evidence: { sourceName: '사용자 가정', sourceUrl: null, baseYear: 2026, note: '' } }
}
const measure = (text: string, size: number, weight = 700) => [...text].length * size * (weight === 500 ? .5 : .65)
const area = { x: 20, y: 30, width: 900, height: 500 }
const inside = (box: { x: number; y: number; width: number; height: number }, outer = area) => box.x >= outer.x && box.y >= outer.y && box.x + box.width <= outer.x + outer.width + 1e-6 && box.y + box.height <= outer.y + outer.height + 1e-6

describe('single physical route service pattern (#71)', () => {
  it('shares one station column sequence and shows local stops / express passes without mutating facilities', () => {
    const r = route(), profiles = [profile(r), profile(r, true)], before = JSON.stringify({ r, profiles })
    const diagram = servicePatternLayout(r, profiles, area, 18, measure)
    expect(diagram.blocks).toHaveLength(1)
    const block = diagram.blocks[0]
    expect(block.stations.map(station => station.id)).toEqual(['s0', 's1', 's2', 's3'])
    expect(block.services.map(service => service.label)).toEqual(['도심 일반', '도심 급행'])
    expect(block.services[0].stops.map(stop => stop.stops)).toEqual([true, true, true, true])
    expect(block.services[1].stops.map(stop => stop.stops)).toEqual([true, false, false, true])
    expect(block.services[0].stops.map(stop => stop.x)).toEqual(block.services[1].stops.map(stop => stop.x))
    expect(JSON.stringify({ r, profiles })).toBe(before)
  })
  it('keeps legacy all-stop profiles and excludes other physical routes', () => {
    const r = route(), old = profile(r); delete old.serviceId; delete old.serviceName; delete old.serviceKind; delete old.stopStationIds
    const diagram = servicePatternLayout(r, [old, { ...profile(route()), routeId: 'other' }], area, 18, measure)
    expect(diagram.blocks[0].services).toHaveLength(1)
    expect(diagram.blocks[0].services[0].label).toBe('일반')
    expect(diagram.blocks[0].services[0].stops.every(stop => stop.stops)).toBe(true)
  })
  it('wraps long names and folds station columns while keeping every text box in the available area', () => {
    const r = route(12); r.stations[3].name = '긴 이름을 가진 정거장 <역> & 연결'; const profiles = [profile(r), profile(r, true)]
    const diagram = servicePatternLayout(r, profiles, { ...area, width: 460, height: 1100 }, 18, measure)
    expect(diagram.blocks.length).toBeGreaterThan(1)
    expect(diagram.blocks.flatMap(block => block.stations.map(station => station.id))).toEqual(r.stations.map(station => station.id))
    for (const block of diagram.blocks) {
      for (const station of block.stations) { expect(inside(station.label, { ...area, width: 460, height: 1100 })).toBe(true); expect(station.lines.join('')).toBe(station.name) }
      for (const service of block.services) expect(inside(service.labelBox, { ...area, width: 460, height: 1100 })).toBe(true)
    }
  })
  it.each(['missing', 'stale', 'duplicate', 'invalid-stops', 'too-small', 'nonfinite'] as const)('rejects %s instead of inventing or clipping a usable pattern', kind => {
    const r = route(), profiles = [profile(r)], bounds = { ...area }
    if (kind === 'missing') profiles.length = 0
    if (kind === 'stale') profiles[0].basis.stations[1].coordinate[0] += .001
    if (kind === 'duplicate') profiles.push(structuredClone(profiles[0]))
    if (kind === 'invalid-stops') profiles[0].stopStationIds = ['s3', 's0']
    if (kind === 'too-small') { bounds.width = 50; bounds.height = 30 }
    if (kind === 'nonfinite') bounds.width = Infinity
    expect(() => servicePatternLayout(r, profiles, bounds, 18, measure)).toThrow()
  })
  it.each(['light', 'dark'] as const)('records editable SVG with all station/service text, stop/pass key and mandatory credits (%s)', theme => {
    const r = route(); r.stations[1].name = '<script>역 & 이름</script>'; const profiles = [profile(r), profile(r, true)]
    const card = cardLayout(1200, 675), diagram = servicePatternLayout(r, profiles, card.map, card.labelSize, measure)
    const ctx = { font: '', textBaseline: 'alphabetic', textAlign: 'left', measureText(text: string) { const [weight, size] = ctx.font.split(' '); const width = measure(text, parseFloat(size), Number(weight)); return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3 } } } as unknown as CanvasRenderingContext2D
    const scene = new SvgScene({ width: 1200, height: 675 }, ctx)
    drawServicePatternCard(scene.context, card, { routeName: r.name, color: r.color!, stationCount: r.stations.length, lengthKm: 1 }, theme, diagram)
    const doc = new DOMParser().parseFromString(scene.serialize(), 'image/svg+xml'), texts = [...doc.querySelectorAll('text')].map(node => node.textContent)
    expect(doc.querySelector('parsererror, script, foreignObject, image')).toBeNull()
    expect(texts).toEqual(expect.arrayContaining([SITE_NAME, SITE_URL, '정차', '통과', '도심 일반', '도심 급행', '© OpenStreetMap contributors']))
    expect(doc.querySelectorAll('circle').length).toBeGreaterThanOrEqual(6)
    expect(servicePatternTexts(r, profiles)).toEqual(expect.arrayContaining(['정차', '통과', '도심 급행', r.stations[1].name]))
  })
})
