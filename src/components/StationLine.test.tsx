import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import InspectorPanel, { StationLineStatus } from './InspectorPanel'
import { appendAnchor } from '../lib/alignment'
import { scenarioPointFeatures } from '../lib/mapFeatures'
import { decorativePunctuation, textOf } from '../lib/koreanText'
import { placeStation, screenNearTest, STATION_SNAP_PIXELS } from '../lib/stationEditing'
import type { Baseline } from '../lib/baseline'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'

const baseline: Baseline = { coverage: null, lines: [], stations: [], tracks: [], error: null }
const routeManagement = { canAddRoute: true, onAddRoute: () => {}, onDeleteRoute: () => {}, onSelectRoute: (_id: string) => {} }
const scenarioOf = (route: ScenarioRoute): Scenario => ({ schemaVersion: 1, id: 's', name: '시나리오', updatedAt: '', dataVersion: 'x', routes: [route] })
const empty: ScenarioRoute = { id: 'r', name: '가상', geometry: { type: 'LineString', coordinates: [] }, stations: [] }
const inspector = (route: ScenarioRoute, index: number, onAttach?: () => void) => renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenarioOf(route)} baseline={baseline} mode="select" selected={{ kind: 'station', index }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onAttachStation={onAttach} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)

describe('station on the line in the inspector (#68)', () => {
  it('offers an attach button for an off-line station and disables it without a line', () => {
    const lone = placeStation(empty, [127, 37.5], () => false, { id: 'a', name: '첫 역' }).route
    const html = inspector(lone, 0, () => {})
    expect(html).toContain('선 밖 역입니다')
    expect(html).toContain('(선 밖 역)')
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>.*선에 붙이기/)
    expect(html).toContain('먼저 노선을 두 점 이상 그려 주세요.')
    expect(decorativePunctuation(textOf(html))).toEqual([])
  })

  it('enables attaching once the route has a segment', () => {
    const route = { ...appendAnchor(appendAnchor(empty, [127, 37.5]), [127.01, 37.5]), stations: [{ id: 'x', name: '떨어진 역', coordinate: [127.005, 37.51] as [number, number] }] }
    const html = renderToStaticMarkup(<StationLineStatus onLine={false} hasLine onAttach={() => {}}/>)
    expect(html).not.toContain('disabled')
    expect(inspector(route, 0, () => {})).not.toContain('먼저 노선을 두 점 이상')
  })

  it('explains that line stations follow edits and drag along the line', () => {
    const route = placeStation(placeStation(empty, [127, 37.5], () => false, { id: 'a', name: '가' }).route, [127.01, 37.5], () => false, { id: 'b', name: '나' }).route
    const html = inspector(route, 1)
    expect(html).toContain('선에 붙은 역입니다')
    expect(html).not.toContain('선에 붙이기')
    expect(html).not.toContain('(선 밖 역)')
  })
})

describe('station tool map support (#68)', () => {
  it('marks map station features as on or off the line with the route color', () => {
    const first = placeStation(empty, [127, 37.5], () => false, { id: 'a', name: '가' }).route
    const off = scenarioPointFeatures(scenarioOf(first)).features.filter(feature => feature.properties!.kind === 'station')
    expect(off.map(feature => feature.properties!.onLine)).toEqual([false])
    const second = placeStation(first, [127.01, 37.5], () => false, { id: 'b', name: '나' }).route
    const both = scenarioPointFeatures(scenarioOf(second)).features.filter(feature => feature.properties!.kind === 'station')
    expect(both.map(feature => feature.properties!.onLine)).toEqual([true, true])
    expect(both[0].properties!.color).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('judges the 24px snap radius in screen pixels between the click and the projected line point', () => {
    // 가짜 project: 기울인 지도처럼 세로 축척이 가로의 3배.
    const project = ([lng, lat]: Coordinate) => ({ x: (lng - 127) / 0.00001, y: (37.5 - lat) / 0.00003 })
    const isNear = screenNearTest(project, { x: 0, y: 0 })
    expect(isNear([127 + 23.9 * 0.00001, 37.5])).toBe(true)
    expect(isNear([127 + 24.5 * 0.00001, 37.5])).toBe(false)
    expect(isNear([127, 37.5 - 23.9 * 0.00003])).toBe(true)
    expect(isNear([127, 37.5 - 25 * 0.00003])).toBe(false)
    expect(isNear([127 + 15 * 0.00001, 37.5 - 15 * 0.00003])).toBe(true)
    expect(isNear([127 + 17 * 0.00001, 37.5 - 17 * 0.00003])).toBe(false)
  })

  it('cannot judge when project throws or gives non-finite pixels', () => {
    expect(screenNearTest(() => ({ x: Number.NaN, y: 0 }), { x: 0, y: 0 })([127, 37.5])).toBeNull()
    expect(screenNearTest(() => ({ x: 0, y: Number.POSITIVE_INFINITY }), { x: 0, y: 0 })([127, 37.5])).toBeNull()
    expect(screenNearTest(() => { throw Error('projection') }, { x: 0, y: 0 })([127, 37.5])).toBeNull()
    expect(STATION_SNAP_PIXELS).toBe(24)
  })
})
