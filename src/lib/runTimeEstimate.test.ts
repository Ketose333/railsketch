import { describe, expect, it } from 'vitest'
import type { Coordinate, RouteAlignment, ScenarioRoute, StationAlong } from '../types'
import { sampleAlignment } from './alignment'
import { alongCoordinate } from './stationAlong'
import { sampleAlignmentSegments } from './alignment'
import { estimateRunTimes, TIME_MARGIN, TRAIN_PRESETS } from './runTimeEstimate'

const METRES = 6371000 * Math.PI / 180
const point = (x: number, y: number): Coordinate => [x / METRES, y / METRES]
const [heavy, light, express] = TRAIN_PRESETS
function route(alignment: RouteAlignment, alongs: (StationAlong | undefined)[]): ScenarioRoute {
  const segments = sampleAlignmentSegments(alignment)
  return { id: 'r', name: '시험선', alignment, geometry: { type: 'LineString', coordinates: sampleAlignment(alignment) }, stations: alongs.map((along, i) => ({ id: `s${i}`, name: `역${i}`, coordinate: along ? alongCoordinate(segments, along) : point(0, 500), ...(along && { along }) })) }
}
const straight = (metres: number, ts = [0, 1]) => route({ anchors: [point(0, 0), point(metres, 0)], controls: [null] }, ts.map(t => ({ segment: 0, t })))
const ids = (value: ScenarioRoute) => value.stations.map(station => station.id)
const expected = (raw: number) => Math.ceil(raw * TIME_MARGIN)

describe('역간 주행시간 추정', () => {
  // 기준값: 원본 26-runtime.js 의 _runProf 를 같은 선형으로 실행한 여유 적용 전 초
  it.each([[heavy, 1000, 70.8084], [heavy, 3000, 160.8084], [light, 1000, 72.1874], [light, 3000, 175.0445], [express, 1000, 73.4165], [express, 3000, 131.0637]] as const)('matches the original on straight track: %o %d m', (train, metres, raw) => {
    const value = straight(metres)
    expect(estimateRunTimes(value, ids(value), train)).toEqual([{ forwardSeconds: expected(raw), reverseSeconds: expected(raw) }])
  })

  it('matches the original on a curve although the stored line is sparsely sampled', () => {
    const value = route({ anchors: [point(0, 0), point(600, 600)], controls: [point(600, 0)] }, [{ segment: 0, t: 0 }, { segment: 0, t: 1 }])
    expect(value.geometry.coordinates.length).toBeLessThan(40)
    const [result] = estimateRunTimes(value, ids(value), heavy)
    expect(Math.abs(result!.forwardSeconds - 69.635 * TIME_MARGIN)).toBeLessThanOrEqual(1.5)
  })

  it('slows down for tight curves', () => {
    const tight = route({ anchors: [point(0, 0), point(500, 0), point(600, 100), point(600, 600)], controls: [null, point(600, 0), null] }, [{ segment: 0, t: 0 }, { segment: 2, t: 1 }])
    const direct = straight(1162)
    expect(estimateRunTimes(tight, ids(tight), heavy)[0]!.forwardSeconds).toBeGreaterThan(estimateRunTimes(direct, ids(direct), heavy)[0]!.forwardSeconds + 5)
  })

  it('runs an express through passed stations and splits the time there', () => {
    const value = straight(3000, [0, 1 / 3, 1])
    const local = estimateRunTimes(value, ids(value), heavy), fast = estimateRunTimes(value, ['s0', 's2'], heavy)
    const sum = (items: typeof fast) => items.reduce((total, item) => total + item!.forwardSeconds, 0)
    expect(sum(fast)).toBeLessThan(sum(local))
    expect(Math.abs(sum(fast) - 160.8084 * TIME_MARGIN)).toBeLessThanOrEqual(2)
    expect(fast[0]!.forwardSeconds).toBeLessThan(local[0]!.forwardSeconds)
  })

  it('computes directions separately', () => {
    const value = straight(3000, [0, 1 / 3, 1])
    const [first] = estimateRunTimes(value, ['s0', 's2'], heavy)
    expect(first!.forwardSeconds).not.toBe(first!.reverseSeconds)
  })

  it('leaves sections with an off-line or coincident station blank instead of guessing', () => {
    const line: RouteAlignment = { anchors: [point(0, 0), point(3000, 0)], controls: [null] }
    const off = route(line, [{ segment: 0, t: 0 }, { segment: 0, t: 0.5 }, undefined])
    expect(estimateRunTimes(off, ids(off), heavy).map(item => item !== null)).toEqual([true, false])
    expect(estimateRunTimes(off, ['s0', 's2'], heavy)).toEqual([null, null])
    const same = route(line, [{ segment: 0, t: 0.5 }, { segment: 0, t: 0.5 }])
    expect(estimateRunTimes(same, ids(same), heavy)).toEqual([null])
  })

  it('handles routes without enough stations or track', () => {
    expect(estimateRunTimes({ id: 'r', name: '빈 노선', geometry: { type: 'LineString', coordinates: [] }, stations: [] }, [], heavy)).toEqual([])
  })
})
