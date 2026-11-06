import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import InspectorPanel, { StationSearchResults, WarningCard, groupWarnings, warningSummary } from './InspectorPanel'
import { setSegmentCurved } from '../lib/alignment'
import type { Baseline } from '../lib/baseline'
import { getWarnings } from '../lib/warnings'
import type { ObstacleKind, ObstacleSnapshot, TileEntry } from '../lib/obstacleTiles'
import type { Obstacle, Scenario, TrackSegment, Warning } from '../types'

const routeManagement = { canAddRoute: true, onAddRoute: () => {}, onDeleteRoute: () => {}, onSelectRoute: (_id: string) => {} }
const scenario: Scenario = { schemaVersion: 1, id: 'scenario', name: '시나리오', updatedAt: '', dataVersion: '2026-09-30', routes: [{ id: 'route', name: '새 노선', geometry: { type: 'LineString', coordinates: [] }, stations: [] }] }
const baseline: Baseline = {
  coverage: { schemaVersion: 1, regionId: 'region', label: '수도권', bbox: [126, 36, 128, 39], asOf: '2026-09-30', completeness: 'draft', reviewedSources: [] },
  lines: [{ id: 'line-a', name: '기존 노선', mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '기관', sourceUrl: 'https://example.org/line', sourceDate: null, verifiedAt: '2026-09-30', note: '' }],
  stations: [{ id: 'station-a', name: '같은 역명', lineIds: ['line-a'], coordinate: null, sourceName: '기관', sourceUrl: 'https://example.org/station', sourceDate: null }],
  tracks: [], error: null,
}
const renderInspector = (warnings: Warning[]) => renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="select" selected={null} selectedExistingStationId={null} warnings={warnings} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/> )

describe('existing station detail', () => {
  it('shows concise read-only station information without the long delete note or source links', () => {
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="select" selected={null} selectedExistingStationId="station-a" warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('기존 노선')
    expect(html).toContain('좌표 없음(지도 위치 표시 불가)')
    expect(html).toContain('원천 날짜 미표기')
    expect(html).toContain('기준망 역은 읽기 전용이며 삭제할 수 없습니다.')
    expect(html).not.toContain('Delete 키를 눌러도 역 자료는 바뀌지 않습니다.')
    expect(html).not.toContain('조사 상태')
    expect(html).not.toContain('승하차 통계와 예측')
    expect(html).not.toContain('현재 제공 자료 없음')
    expect(html).not.toContain('https://example.org/station')
    expect(html).not.toContain('역 기술 상세와 원천 링크')
    expect(html).not.toContain('station-a')
    expect(html).not.toContain('역명 출처')
  })

  it('shows source institutions without exposing the technical source links', () => {
    const namedStation = { ...baseline.stations[0], id: 'maglev-first', name: '인천공항 제1 여객터미널',
      sourceName: 'OpenStreetMap contributors / Geofabrik', sourceUrl: 'https://www.openstreetmap.org/node/3832481411',
      nameSourceName: '인천국제공항공사', nameSourceUrl: 'https://www.airport.kr/ap_ko/985/subview.do' }
    const data = { ...baseline, stations: [namedStation] }
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={data} mode="select" selected={null} selectedExistingStationId="maglev-first" warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('인천공항 제1 여객터미널')
    expect(html).toContain('OpenStreetMap contributors / Geofabrik')
    expect(html).toContain('역명 출처')
    expect(html).toContain('인천국제공항공사')
    expect(html).not.toContain('https://www.openstreetmap.org/node/3832481411')
    expect(html).not.toContain('https://www.airport.kr/ap_ko/985/subview.do')
    expect(html).not.toContain('역 기술 상세와 원천 링크')
  })

  it('explains that selecting a search result connects it in connect mode', () => {
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="connect" selected={{ kind: 'station', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('검색 결과를 누르면 해당 기존 역에 연결합니다')
  })
})

describe('station lookup and technical evidence presentation', () => {
  it('keeps same-name facilities separate while removing IDs from the displayed search labels', () => {
    const stations = [
      { ...baseline.stations[0], id: 'facility-a', coordinate: [127, 37] as [number, number] },
      { ...baseline.stations[0], id: 'facility-b', coordinate: null },
    ]
    const html = renderToStaticMarkup(<StationSearchResults stations={stations} lines={baseline.lines} selectedId="facility-b" onSelect={() => {}}/>)
    const displayed = html.replace(/<[^>]*>/g, '')
    expect(displayed.match(/같은 역명/g)).toHaveLength(2)
    expect(displayed).toContain('지도 위치 있음')
    expect(displayed).toContain('좌표 없음')
    expect(displayed).toContain('기존 노선')
    expect(displayed).not.toContain('facility-')
    expect(html).toContain('data-station-id="facility-b" class="selected"')
    expect(renderToStaticMarkup(<StationSearchResults stations={[]} lines={baseline.lines} selectedId={null} onSelect={() => {}}/>)).toContain('일치하는 역이 없습니다.')
  })
  it('keeps concise station information while omitting technical IDs, coordinates, and links', () => {
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="select" selected={null} selectedExistingStationId="station-a" warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    const beforeDetails = html.split('<details')[0]
    expect(beforeDetails).toContain('기관')
    expect(beforeDetails).toContain('좌표 없음(지도 위치 표시 불가)')
    expect(beforeDetails).not.toContain('조사 상태')
    expect(beforeDetails).not.toContain('station-a')
    expect(beforeDetails).not.toContain('https://example.org/station')
    expect(html).not.toContain('<details')
  })
  it('exposes only the selected segment curve toggle with its active state and sketch limitation', () => {
    const drawn = { ...scenario, routes: [setSegmentCurved({ ...scenario.routes[0], geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.02, 37]] } }, 0, true)] }
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={drawn} baseline={baseline} mode="select" selected={{ kind: 'segment', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onSetCurved={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('aria-label="구간 1 선형"')
    expect(html).toContain('aria-pressed="true">곡선')
    expect(html).toContain('손잡이를 당겨 곡선 모양을 바꾸세요')
    expect(html).toContain('측량 선형이나 곡선반경 설계 인증은 아닙니다.')
  })
  it('keeps warning navigation concise and leaves shared source credits to the panel', () => {
    const evidence = 'OpenStreetMap contributors(2026-09-28), OSM way 123, 456. 높이와 터널 정보가 없어 실제 충돌은 판정할 수 없습니다. 출처: https://www.openstreetmap.org/way/123'
    const html = renderToStaticMarkup(<WarningCard warning={{ id: 'warning', type: 'planar_crossing', severity: 'review', location: [127, 37], message: '기존 물리 선로와 평면상 교차합니다.', evidence }} onSelect={() => {}}/>)
    const button = html.match(/<button[\s\S]*?<\/button>/)![0]
    expect(button).not.toContain('OpenStreetMap contributors')
    expect(button).not.toContain('실제 충돌은 판정할 수 없습니다.')
    expect(button).not.toContain('OSM way')
    expect(button).not.toContain('<details')
    expect(html).not.toContain('<details')
    expect(warningSummary('노선이 지나는 타일 10개 중 자료 미수록 3개, 아직 읽지 못함 2개, 읽기 실패 1개. 해당 타일 구간은 검사하지 않았습니다(예: 1_1, 타일 키 x_y).')).toContain('자료 미수록 3개')
  })
})

describe('route color field (#59)', () => {
  const render = (data: Scenario, onChangeRouteColor?: (color: string) => void) => renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={data} baseline={baseline} mode="select" selected={null} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeRouteColor={onChangeRouteColor} onCommitRouteColor={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)

  it('shows a color input with a preview swatch for the chosen route color', () => {
    const html = render({ ...scenario, routes: [{ ...scenario.routes[0], color: '#12AB9F' }] }, () => {})
    expect(html).toContain('노선 색상')
    expect(html).toMatch(/<input[^>]*type="color"[^>]*value="#12ab9f"/)
    expect(html).toContain('aria-label="가상 노선 색상 선택"')
    expect(html).toMatch(/class="route-color-preview"[^>]*data-color="#12AB9F"[^>]*background-color:#12AB9F/)
    expect(html).toMatch(/class="rail-icon heading-tile" style="background-color:#004A85;color:/)
    expect(html).toContain('#12AB9F</code>')
    expect(html).not.toMatch(/type="color"[^>]*disabled/)
  })

  it('explains that Delete affects only the selected object and may reset adjacent alignment', () => {
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="select" selected={{ kind: 'vertex', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('선택한 선형 점만 제거합니다.')
    expect(html).toContain('연결된 곡선이나 도로 참고 경로가 초기화될 수 있으며')
    expect(html).toContain('노선 전체는 삭제하지 않습니다.')
    expect(html).toContain('aria-label="선택한 선형 점 삭제"')
  })

  it('explains that a line segment cannot be deleted without breaking the continuous route', () => {
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={baseline} mode="select" selected={{ kind: 'segment', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/> )
    expect(html).toContain('선 구간은 삭제할 수 없습니다. 연속 경로를 유지하려면 선형 점을 선택해 제거하세요.')
    expect(html).toContain('Delete 키를 누르면 안내가 표시됩니다.')
    expect(html).not.toContain('aria-label="선택한 선형 점 삭제"')
  })

  it('omits the station display offset note and technical coordinate details', () => {
    const source: [number, number] = [126.458091, 37.447549]
    const line = { ...baseline.lines[0], id: 'arex-airport-railroad', trackSegmentIds: ['track'] }
    const station = { ...baseline.stations[0], id: 'kr15041331-arex-airport-railroad-terminal', name: '인천공항1터미널', lineIds: [line.id], coordinate: source }
    const segment: TrackSegment = { id: 'track', geometry: { type: 'LineString', coordinates: [[source[0], source[1] + .001], [source[0] + .001, source[1] + .001]] }, sourceName: 'OSM', sourceUrl: 'https://example.org/track', sourceDate: '2026-09-28', railway: 'subway', osmWayId: 1 }
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={scenario} baseline={{ ...baseline, lines: [line], stations: [station], tracks: [segment] }} mode="select" selected={null} selectedExistingStationId={station.id} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/> )
    expect(html).toContain('인천공항1터미널')
    expect(html).not.toContain('지도 표시점은 원천 좌표')
    expect(html).not.toContain('원천 좌표는 변경하지 않았습니다.')
    expect(html).not.toContain('37.447549, 126.458091 (WGS84)')
    expect(html).not.toContain('https://example.org/station')
    expect(station.coordinate).toEqual(source)
  })

  it('shows the default blue for legacy routes without a color', () => {
    const html = render(scenario, () => {})
    expect(html).toMatch(/type="color"[^>]*value="#004a85"/)
    expect(html).toContain('#004A85</code>')
  })

  it('uses the chosen fill and readable digits for every station number badge', () => {
    const stations = Array.from({ length: 3 }, (_, index) => ({ id: String(index), name: `역 ${index + 1}`, coordinate: [127, 37] as [number, number] }))
    for (const [color, foreground] of [['#ffffff', '#000000'], ['#000000', '#ffffff'], ['#004A85', '#ffffff']]) {
      const html = render({ ...scenario, routes: [{ ...scenario.routes[0], color, stations }] })
      const badges = html.match(/class="station-number"[^>]*>\d<\/span>/g)!
      expect(badges).toHaveLength(3)
      badges.forEach(badge => expect(badge).toContain(`background-color:${color};color:${foreground}`))
    }
  })

  it('disables the picker when no change handler is wired', () => {
    expect(render(scenario)).toMatch(/type="color"[^>]*disabled/)
  })
})

describe('road follow control (#59)', () => {
  const routeWith = (paths?: ([number, number][] | null)[]) => ({ ...scenario.routes[0], geometry: { type: 'LineString' as const, coordinates: paths?.[0] ?? [[127, 37], [127.02, 37]] as [number, number][] }, alignment: { anchors: [[127, 37], [127.02, 37]] as [number, number][], controls: [null], ...(paths && { paths }) } })
  const render = (data: Scenario, roadStatus: { segment: number; phase: 'index' | 'tiles' | 'search' } | null = null) => renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={data} baseline={baseline} mode="select" selected={{ kind: 'segment', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onSetCurved={() => {}} roadStatus={roadStatus} onFollowRoad={() => {}} onCancelRoad={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)

  it('offers the road button for a selected segment with the honesty notice', () => {
    const html = render({ ...scenario, routes: [routeWith()] })
    expect(html).toMatch(/<button class="road-button" aria-pressed="false">.*도로 따라가기<\/button>/)
    expect(html).toContain('공식 철도 선형이나 설계 적합, 운행 가능 여부를 인증하지 않습니다')
    expect(html).toContain('일방통행, 폭, 고도, 철도 곡률을 반영하지 않으며')
    expect(html).toMatch(/aria-pressed="true"[^>]*>직선/)
  })

  it('marks an applied road path and explains how to clear it', () => {
    const html = render({ ...scenario, routes: [routeWith([[[127, 37], [127.01, 37.003], [127.02, 37]]])] })
    expect(html).toMatch(/class="road-button" aria-pressed="true">.*도로 다시 따라가기/)
    expect(html).toMatch(/aria-pressed="false"[^>]*>직선/)
    expect(html).toContain('직선이나 곡선을 누르면 해제됩니다')
  })

  it('shows progress with a cancel button while searching', () => {
    const html = render({ ...scenario, routes: [routeWith()] }, { segment: 0, phase: 'tiles' })
    expect(html).toContain('role="status"')
    expect(html).toContain('주변 도로 자료 읽는 중')
    expect(html).toMatch(/<button class="text-button">.*취소<\/button>/)
    expect(html).not.toContain('class="road-button"')
  })
})

describe('editor panel copy spacing (#65)', () => {
  it('keeps sentences apart in the rendered inspector text', async () => {
    const { joinedSentences, textOf } = await import('../lib/koreanText')
    const curved = setSegmentCurved({ ...scenario.routes[0], geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37.1]] }, alignment: { anchors: [[127, 37], [127.1, 37.1]], controls: [null] } }, 0, true)
    const html = renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={{ ...scenario, routes: [curved] }} baseline={baseline} mode="connect" selected={{ kind: 'segment', index: 0 }} selectedExistingStationId="station-a" warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onSetCurved={() => {}} onFollowRoad={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(joinedSentences(textOf(html))).toEqual([])
  })
})

describe('경고 요약과 유형별 묶음', () => {
  it('renders only the required missing-data sentence even for legacy error evidence', () => {
    for (const id of ['buildings-unavailable', 'building-tiles-route', 'underground-unavailable']) {
      const message = id === 'underground-unavailable' ? '매설물 위치와 깊이 자료가 없습니다.' : '건물 자료를 읽지 못했습니다.'
      const html = renderToStaticMarkup(<WarningCard warning={{ id, type: 'insufficient_data', severity: 'unknown', location: null, message: '옛 안내', evidence: 'HTTP 404 /data/private.json. 추가 설명' }} onSelect={() => {}}/>)
      expect(html).toContain(message)
      for (const hidden of ['옛 안내', 'HTTP', '/data/', '추가 설명', '<small>', '<details']) expect(html).not.toContain(hidden)
    }
  })
  const tileIndex = (kind: ObstacleKind, tiles: Record<string, { count: number }>) => ({ schemaVersion: 1 as const, kind, tileSize: 0.02, origin: [126, 36.5] as [number, number], clipped: false, sourceName: '테스트 기관', sourceUrl: 'https://example.org/source', sourceDate: '2026-01-01', tiles })
  const building: Obstacle = { id: 'b1', kind: 'building', geometry: { type: 'Polygon', coordinates: [[[127.0005, 36.999], [127.002, 36.999], [127.002, 37.001], [127.0005, 37.001], [127.0005, 36.999]]] } }
  const obstacles: ObstacleSnapshot = {
    building: { status: 'ready', index: tileIndex('building', { '49_25': { count: 0 }, '50_25': { count: 1 } }), tiles: new Map<string, TileEntry>([['50_25', { state: 'loaded', items: [building] }]]) },
    waterway: { status: 'ready', index: tileIndex('waterway', { '49_25': { count: 1 }, '50_25': { count: 1 } }), tiles: new Map<string, TileEntry>([['49_25', { state: 'failed', message: '읽기 실패' }]]) },
  }
  const track: TrackSegment = { id: 'track', geometry: { type: 'LineString', coordinates: [[127.0002, 36.999], [127.0002, 37.001]] }, sourceName: 'OSM', sourceUrl: 'https://www.openstreetmap.org/way/1', sourceDate: '2026-09-28', railway: 'rail', osmWayId: '1' }
  const drawn: Scenario = { ...scenario, routes: [{ ...scenario.routes[0], geometry: { type: 'LineString', coordinates: [[126.999, 37], [127.001, 37], [126.999, 37.0003]] } }] }
  const card = (warning: Warning) => renderToStaticMarkup(<WarningCard warning={warning} onSelect={() => {}}/>)
  const visibleText = (html: string) => html.match(/<button[\s\S]*?<\/button>/)![0]
  const real = getWarnings(drawn, [track], obstacles, true)
  const outside = getWarnings(drawn, [track], obstacles, true, [127.5, 36, 128, 39])

  it('만든 경고가 평면 교차, 하천, 건물, 판정 불가, 지하 지장물, 급곡선을 모두 포함한다', () => {
    const messages = [...real, ...outside].map(warning => warning.message).join(' / ')
    for (const expected of ['기존 물리 선로와 평면상 교차', '건물과 평면상 교차', '하천 평면 교차 여부는 판정할 수 없습니다', '매설물 위치와 깊이 자료가 없습니다', '꺾입니다', '검사 범위 밖']) expect(messages).toContain(expected)
  })

  it('반복 경고를 유형별로 묶고 각 위치를 유지한다', () => {
    const repeated = [
      { id: 'obstacle-route-1-building-a', type: 'planar_crossing' as const, severity: 'review' as const, location: [127, 37] as [number, number], message: '건물과 평면상 교차하거나 겹칩니다.', evidence: '출처 증거' },
      { id: 'obstacle-route-2-building-b', type: 'planar_crossing' as const, severity: 'review' as const, location: [127.1, 37.1] as [number, number], message: '건물과 평면상 교차하거나 겹칩니다.', evidence: '출처 증거' },
      { id: 'cross-route-0', type: 'planar_crossing' as const, severity: 'review' as const, location: [127.2, 37.2] as [number, number], message: '기존 물리 선로와 평면상 교차합니다 (2개 선로 조각).', evidence: '출처 증거' },
      { id: 'cross-route-1', type: 'planar_crossing' as const, severity: 'review' as const, location: [127.3, 37.3] as [number, number], message: '기존 물리 선로와 평면상 교차합니다 (6개 선로 조각).', evidence: '출처 증거' },
      { id: 'cross-more-route', type: 'planar_crossing' as const, severity: 'review' as const, location: null, message: '선로 교차 후보 외 3건은 목록에서 생략했습니다.', evidence: '교차가 많아 처음 일부만 목록에 표시합니다. 노선을 나눠 확인해 주세요.' },
      { id: 'outside-segments-a', type: 'insufficient_data' as const, severity: 'unknown' as const, location: null, message: '원천 추출 경계를 통과하는 1개 구간은 판정할 수 없습니다.', evidence: '경계 상세 A' },
      { id: 'outside-segments-b', type: 'insufficient_data' as const, severity: 'unknown' as const, location: null, message: '원천 추출 경계를 통과하는 1개 구간은 판정할 수 없습니다.', evidence: '경계 상세 B' },
    ]
    const groups = groupWarnings(repeated)
    expect(groups.map(group => [group.label, group.warnings.length])).toEqual([['건물과 평면 교차', 2], ['기존 선로와 평면 교차', 3], ['원천 추출 경계를 통과하는 1개 구간은 판정할 수 없습니다.', 2]])
    expect(groups[0].warnings.map(warning => warning.location)).toEqual([[127, 37], [127.1, 37.1]])
    const html = renderInspector(repeated)
    expect(html).toContain('건물과 평면 교차 · 2건')
    expect(html).not.toContain('첫 위치로 이동합니다. 목록을 펼쳐 다른 위치도 선택하세요.')
    expect(html).toContain('위치별로 보기')
    expect(html).toContain('위치 1 · 127.0000, 37.0000')
    expect(html).toContain('위치 2 · 127.1000, 37.1000')
    expect(html).toContain('2개 선로 조각')
    expect(html).toContain('6개 선로 조각')
    expect(html).toContain('노선을 나눠 확인해 주세요')
    expect(html).toContain('세부 내용을 펼쳐 확인하세요.')
    expect(html).toContain('<summary>세부 내용</summary>')
    expect(html).toContain('aria-label="원천 추출 경계를 통과하는 1개 구간은 판정할 수 없습니다. 세부 내용" tabindex="0"')
    expect(html).not.toContain('나머지 1건 보기')
    expect(html.match(/https:\/\/www\.openstreetmap\.org\/copyright/g)).toHaveLength(1)
    expect(html.match(/https:\/\/download\.geofabrik\.de\/asia\/south-korea\.html/g)).toHaveLength(1)
    expect(html.match(/높이·터널 정보를 반영하지 않은 검토 후보/g)).toHaveLength(1)
  })

  it('반복 출처·높이 한계·기술 상세는 카드마다 되풀이하지 않는다', () => {
    for (const warning of [...real, ...outside]) {
      const summary = warningSummary(warning.evidence)
      const html = card(warning)
      expect(html).not.toContain('<details')
      expect(html).not.toContain('검토 근거와 기술 상세')
      expect(summary).not.toContain('OpenStreetMap contributors')
      expect(summary).not.toContain('Geofabrik')
      expect(summary).not.toContain('높이와 터널 정보가 없어')
      expect(summary).not.toContain('수직 위치가 없어')
      expect(visibleText(html)).not.toContain('https://')
      expect(visibleText(html)).not.toContain('OSM way')
    }
  })

  it('짧은 요약에는 조사 범위와 자료 수신 상태가 남는다', () => {
    const find = (id: RegExp, list = real) => list.find(warning => id.test(warning.id))!
    const summaryOf = (warning: Warning) => visibleText(card(warning))
    expect(summaryOf(find(/^cross-/))).not.toContain('실제 충돌은 판정할 수 없습니다')
    expect(summaryOf(find(/^cross-/))).not.toContain('2026-09-28')
    expect(summaryOf(find(/^obstacle-/))).not.toContain('실제 간섭은 판정할 수 없습니다')
    expect(summaryOf(find(/^obstacle-/))).not.toContain('테스트 기관')
    expect(summaryOf(find(/^waterway-tiles-/))).toContain('읽기 실패 1개')
    expect(summaryOf(find(/^underground-unavailable/))).toContain('매설물 위치와 깊이 자료가 없습니다.')
    expect(summaryOf(find(/^outside-/, outside))).toContain('자료의 조사 범위를 벗어났습니다')
  })
})

describe('nearest existing station suggestion (#90)', () => {
  const near: Baseline = { ...baseline, stations: [{ ...baseline.stations[0], id: 'near', name: '근처 역', coordinate: [127.004, 37.5] }, { ...baseline.stations[0], id: 'far', name: '먼 역', coordinate: [128, 38] }] }
  const render = (station: Partial<Scenario['routes'][number]['stations'][number]>, onConnect?: (id: string) => void) => renderToStaticMarkup(<InspectorPanel {...routeManagement} scenario={{ ...scenario, routes: [{ ...scenario.routes[0], stations: [{ id: 's', name: '새 역', coordinate: [127, 37.5], ...station }] }] }} baseline={near} mode="select" selected={{ kind: 'station', index: 0 }} selectedExistingStationId={null} warnings={[]} canRetryTiles={false} onRetryTiles={() => {}} onSelectStation={() => {}} onSelectExistingStation={() => {}} onChangeScenarioName={() => {}} onChangeRouteName={() => {}} onChangeStationName={() => {}} onRemove={() => {}} onDisconnect={() => {}} onWarningClick={() => {}} collapsed={false} onToggleCollapsed={() => {}} onConnectExistingStation={onConnect}/>)
  it('shows the closest station with its distance and an explicit connect button', () => {
    const html = render({}, () => {})
    expect(html).toContain('role="group" aria-label="가까운 기존 역"')
    expect(html).toMatch(/<strong>근처 역<\/strong><span class="nearest-distance">350m<\/span>/)
    expect(html).toContain('aria-label="가까운 기존 역 근처 역에 연결"')
    expect(html).not.toContain('먼 역')
    expect(render({})).toMatch(/<button type="button" class="line-action" disabled="" aria-label="가까운 기존 역 근처 역에 연결"/)
  })
  it('hides the suggestion for connected, interchange or far stations', () => {
    expect(render({ connectsToStationId: 'near' }, () => {})).not.toContain('nearest-existing')
    expect(render({ interchangeId: 'x' }, () => {})).not.toContain('nearest-existing')
    expect(render({ coordinate: [129, 35] }, () => {})).not.toContain('nearest-existing')
  })
})

describe('mobile selection markers (#89)', () => {
  const base = { ...routeManagement, scenario, baseline, warnings: [], canRetryTiles: false, onRetryTiles: () => {}, onSelectStation: () => {}, onSelectExistingStation: () => {}, onChangeScenarioName: () => {}, onChangeRouteName: () => {}, onChangeStationName: () => {}, onRemove: () => {}, onDisconnect: () => {}, onWarningClick: () => {}, collapsed: false, onToggleCollapsed: () => {} }
  const markers = (html: string) => [...html.matchAll(/class="([^"]*inspector-selection[^"]*)"/g)].map(match => match[1])
  it('marks the empty note, existing-station card and selected card for the mobile selection sheet', () => {
    expect(markers(renderToStaticMarkup(<InspectorPanel {...base} mode="select" selected={null} selectedExistingStationId={null}/>))).toEqual(['empty-note inspector-selection selection-empty'])
    const existing = renderToStaticMarkup(<InspectorPanel {...base} mode="select" selected={null} selectedExistingStationId="station-a"/>)
    expect(markers(existing)).toEqual(['selected-card existing-detail inspector-selection'])
    // 선택 화면은 panel-body 의 직계 자식만 보이므로 기존 역 카드는 검색 구역 밖에 있어야 한다.
    expect(existing).toMatch(/<\/section><section class="selected-card existing-detail inspector-selection"/)
    expect(markers(renderToStaticMarkup(<InspectorPanel {...base} mode="select" selected={{ kind: 'station', index: 0 }} selectedExistingStationId={null}/>))).toEqual(['selected-card inspector-selection'])
  })
})
