import { describe, expect, it } from 'vitest'
import type { Coordinate, Coverage } from '../types'
import scope from '../data/coverage-scope.json'
import boundary from '../data/source-boundary.json'
import { coverageContains, coverageContainsSegment, radialDistance } from './coverageScope'

const coverage: Coverage = { schemaVersion: 1, regionId: 'seoul-station-300km', label: '서울역 중심 300km', bbox: scope.bbox as Coverage['bbox'], radialScope: { ...scope, radiusMetres: 300000, center: scope.center as Coordinate }, sourceBoundary: boundary as Coverage['sourceBoundary'], asOf: '2026-10-05', completeness: 'draft', reviewedSources: [] }
it('national scope includes Mokpo, Busan and Jeju without a radial cap', () => {
  const national = { ...coverage, regionId: 'south-korea', radialScope: undefined }
  for (const point of [[126.385, 34.791], [129.04, 35.11], [126.53, 33.5]] as Coordinate[]) expect(coverageContains(point, national)).toBe(true)
  expect(coverageContains([126.58, 38.15], national)).toBe(false)
  expect(coverageContains([126.969468, 37.557863], { ...national, sourceBoundary: undefined })).toBe(false)
})
it('rejects a segment through a source hole even though both endpoints are inside', () => {
  const extent: Coverage = { ...coverage, radialScope: undefined, bbox: [0, 0, 4, 4], sourceBoundary: { ...boundary, geometry: { type: 'MultiPolygon', coordinates: [[[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]] } } }
  expect(coverageContains([0.5, 2], extent)).toBe(true)
  expect(coverageContains([3.5, 2], extent)).toBe(true)
  expect(coverageContainsSegment([0.5, 2], [3.5, 2], extent)).toBe(false)
  expect(coverageContainsSegment([0.2, 0.2], [0.8, 0.8], extent)).toBe(true)
})
it('rejects a segment connecting separate source polygons', () => {
  const extent: Coverage = { ...coverage, radialScope: undefined, bbox: [0, 0, 4, 4], sourceBoundary: { ...boundary, geometry: { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 4], [0, 4], [0, 0]]], [[[3, 0], [4, 0], [4, 4], [3, 4], [3, 0]]]] } } }
  expect(coverageContains([0.5, 2], extent)).toBe(true)
  expect(coverageContains([3.5, 2], extent)).toBe(true)
  expect(coverageContainsSegment([0.5, 2], [3.5, 2], extent)).toBe(false)
})
describe('Seoul Station radial coverage', () => {
  it('includes Gwangju, Naju, Daegu and Pohang using the same radius', () => {
    for (const point of [[126.7915, 35.1377], [126.7179, 35.0144], [128.596, 35.875], [129.343, 36.071]] as Coordinate[]) expect(coverageContains(point, coverage)).toBe(true)
    expect(radialDistance(scope.center as Coordinate, [126.7915, 35.1377])).toBeGreaterThan(269000)
  })
  it('rejects Mokpo and circular envelope corners', () => {
    expect(coverageContains([126.385, 34.791], coverage)).toBe(false)
    expect(coverageContains([123.6, 34.9], { ...coverage, sourceBoundary: undefined })).toBe(false)
  })
  it('does not count northern extraction gaps as covered', () => {
    expect(coverageContains([126.58, 38.15], coverage)).toBe(false)
    expect(coverageContains([126.969468, 37.557863], coverage)).toBe(true)
  })
  it('requires the entire catchment inside the radius and source footprint', () => {
    const point: Coordinate = [126.969468, 34.87]
    expect(coverageContains(point, { ...coverage, sourceBoundary: undefined })).toBe(true)
    expect(coverageContains(point, { ...coverage, sourceBoundary: undefined }, 2000)).toBe(false)
  })
  it('keeps older rectangular fixtures compatible', () => {
    expect(coverageContains([127, 37], [126, 36, 128, 38], 500)).toBe(true)
    expect(coverageContains([126, 36], [126, 36, 128, 38], 500)).toBe(false)
  })
})
