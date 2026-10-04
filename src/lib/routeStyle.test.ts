import { describe, expect, it } from 'vitest'
import { VIRTUAL_LINE_COLOR } from '../config'
import { appendAnchor, moveAnchor, moveCurveHandle, removeAnchor, setSegmentCurved } from './alignment'
import { scenarioLineFeatures, scenarioPointFeatures, selectedScenarioSegmentFeature } from './mapFeatures'
import { editHandlePaint, lineCasingWidth, lineWidth, LINE_CASING_EXTRA_WIDTH, LINE_WIDTH_STOPS, selectionCasingWidth, selectionWidth, stationCirclePaint, stationLabelLayout, stationLabelPaint, THEME_PAINT, zoomedWidth } from './theme'
import type { Scenario, ScenarioRoute } from '../types'

const route = (color?: string): ScenarioRoute => {
  let next: ScenarioRoute = { id: 'r', name: '가상', geometry: { type: 'LineString', coordinates: [] }, stations: [{ id: 'a', name: '가상역', coordinate: [127, 37.5] }], ...(color && { color }) }
  next = appendAnchor(next, [127, 37.5])
  next = appendAnchor(next, [127.01, 37.505])
  return setSegmentCurved(next, 0, true)
}
const scenario = (color?: string): Scenario => ({ schemaVersion: 1, id: 's', name: 's', updatedAt: '', dataVersion: 'x', routes: [route(color)] })
const byKind = (collection: GeoJSON.FeatureCollection, kind: string) => collection.features.filter(feature => feature.properties?.kind === kind).map(feature => feature.properties!)

describe('virtual route color on map features (#59)', () => {
  it('applies the chosen color to the line, edit handles and selection highlight', () => {
    const data = scenario('#1188ff')
    expect(byKind(scenarioLineFeatures(data), 'virtual')[0].color).toBe('#1188ff')
    const points = scenarioPointFeatures(data)
    expect(byKind(points, 'vertex').map(item => item.color)).toEqual(['#1188ff', '#1188ff'])
    expect(byKind(points, 'control').map(item => item.color)).toEqual(['#1188ff'])
    expect(byKind(selectedScenarioSegmentFeature(data, 0), 'selected-segment')[0].color).toBe('#1188ff')
  })

  it('falls back to the default blue for legacy routes', () => {
    const data = scenario()
    expect(byKind(scenarioLineFeatures(data), 'virtual')[0].color).toBe(VIRTUAL_LINE_COLOR)
    expect(byKind(scenarioPointFeatures(data), 'vertex')[0].color).toBe(VIRTUAL_LINE_COLOR)
  })

  it('preserves the color through curve and anchor edits', () => {
    let edited = route('#1188ff')
    edited = moveCurveHandle(edited, 0, [127.006, 37.51])
    edited = moveAnchor(edited, 1, [127.02, 37.5])
    edited = appendAnchor(edited, [127.03, 37.5])
    edited = removeAnchor(edited, 2)
    edited = setSegmentCurved(edited, 0, false)
    expect(edited.color).toBe('#1188ff')
  })

  it('keeps virtual station names for the shared station label style', () => {
    expect(byKind(scenarioPointFeatures(scenario()), 'station')).toMatchObject([{ kind: 'station', index: 0, name: '가상역', onLine: true }]) // 첫 앵커 위 역은 두 번째 앵커가 생길 때 선에 붙는다(#68)
  })
})

describe('shared line and station style (#59)', () => {
  it('builds every width from one zoom interpolation over the same stops', () => {
    const stops = LINE_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, width])
    expect(lineWidth()).toEqual(['interpolate', ['linear'], ['zoom'], ...stops])
    expect(zoomedWidth(width => width)).toEqual(lineWidth())
    expect(lineCasingWidth(1)).toEqual(['interpolate', ['linear'], ['zoom'], ...LINE_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, ['+', ['*', 1, width], LINE_CASING_EXTRA_WIDTH]])])
    expect(selectionWidth()).toEqual(['interpolate', ['linear'], ['zoom'], ...LINE_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, width * 2.4])])
    expect(selectionCasingWidth()).toEqual(['interpolate', ['linear'], ['zoom'], ...LINE_WIDTH_STOPS.flatMap(([zoom, width]) => [zoom, width * 2.4 + 3])])
  })

  it('uses theme colors for station circles and labels', () => {
    for (const theme of ['dark', 'light'] as const) {
      expect(stationCirclePaint(theme)).toMatchObject({ 'circle-color': THEME_PAINT[theme].stationFill, 'circle-stroke-color': THEME_PAINT[theme].stationStroke })
      expect(stationLabelPaint(theme)).toMatchObject({ 'text-color': THEME_PAINT[theme].stationText, 'text-halo-color': THEME_PAINT[theme].stationFill })
    }
    expect(stationLabelLayout()['text-field']).toEqual(['get', 'name'])
  })

  it('keeps edit anchors and curve handles distinct from stations and colored by the route', () => {
    for (const theme of ['dark', 'light'] as const) {
      const station = stationCirclePaint(theme)
      for (const kind of ['vertex', 'control'] as const) {
        const handle = editHandlePaint(kind)
        expect(handle).not.toEqual(station)
        expect(JSON.stringify(handle)).toContain('["get","color"]')
        expect(JSON.stringify(station)).not.toContain('["get","color"]')
      }
    }
    expect(editHandlePaint('vertex')).not.toEqual(editHandlePaint('control'))
  })
})
