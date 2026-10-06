import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import LayerPanel, { LineChip, LineDetail } from './LayerPanel'
import { readFileSync } from 'node:fs'
import { LINE_COLORS, NEUTRAL_LINE_COLOR, VISUAL_TOKENS } from '../config'
import type { Baseline } from '../lib/baseline'
import type { NetworkStatus, RailLine } from '../types'

const sourceLines = JSON.parse(readFileSync(new URL('../../public/data/rail-lines.json', import.meta.url), 'utf8')) as RailLine[]

const visible: Record<NetworkStatus, boolean> = { operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }
const line: RailLine = { id: 'fixture-line', name: '검토 노선', mode: 'conventional', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '원천 기관', sourceUrl: 'https://example.org/line', sourceDate: null, verifiedAt: '2026-10-02', note: '원천 확인 메모' }
const baseline: Baseline = {
  coverage: { schemaVersion: 1, regionId: 'region', label: '수도권', bbox: [126, 36, 128, 39], asOf: '2026-10-02', completeness: 'draft', reviewedSources: [] },
  lines: [], stations: [], tracks: [
    { id: 'part-a', railway: 'rail', osmWayId: 1, geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37.01]] }, sourceName: 'OSM', sourceUrl: 'https://example.org/track/1', sourceDate: '2026-09-28' },
    { id: 'part-b', railway: 'rail', osmWayId: 2, geometry: { type: 'LineString', coordinates: [[127.3, 37.3], [127.31, 37.31]] }, sourceName: 'OSM', sourceUrl: 'https://example.org/track/2', sourceDate: '2026-09-28' },
  ], error: null,
}

function render(extra: Partial<RailLine>, selectedLineId: string | null = null, options: { soloLineId?: string | null; stations?: Baseline['stations'] } = {}) {
  return renderToStaticMarkup(<LayerPanel baseline={{ ...baseline, lines: [{ ...line, ...extra }], stations: options.stations ?? [{ ...station('default', null), lineIds: [extra.id ?? line.id] }] }} visible={visible} toggle={() => {}} selectedLineId={selectedLineId} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}} soloLineId={options.soloLineId ?? null} setSoloLine={() => {}}/>)
}
/** 행 요약(<summary>)과 펼친 영역을 나눠 본다. */
function parts(html: string) {
  const row = html.slice(html.indexOf('<details class="line-row'))
  const summary = row.slice(0, row.indexOf('</summary>'))
  const basic = row.slice(row.indexOf('</summary>'))
  return { summary, basic }
}
const station = (id: string, coordinate: [number, number] | null = [127, 37]) => ({ id, name: id, lineIds: [line.id], coordinate, sourceName: 's', sourceUrl: 'https://example.org/s', sourceDate: null })

describe('역 없는 노선 목록 제외', () => {
  it('hides zero-station lines even with mapped geometry and removes empty status groups', () => {
    const empty = { ...line, id: 'empty', name: '역 없는 계획', status: 'concept' as const, trackSegmentIds: ['part-a'] }
    const input = { ...baseline, lines: [line, empty], stations: [station('registered', null)] }
    const html = renderToStaticMarkup(<LayerPanel baseline={input} visible={visible} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain('검토 노선'); expect(html).toContain('역 1개')
    expect(html).not.toContain('역 없는 계획'); expect(html).not.toContain('<strong>구상</strong>')
    expect(html).toContain('<strong>운영 중</strong><em>1</em>')
    expect(input.lines).toHaveLength(2)
  })
  it('shows no zero-count groups when all lines have no stations', () => {
    expect(render({}, null, { stations: [] })).not.toContain('line-row')
    expect(render({}, null, { stations: [] })).not.toContain('layer-head')
  })
})

describe('line rows and minimal detail (#65, #67)', () => {
  it('shows formal regional names in the editor', () => {
    const { summary } = parts(render({ id: 'korail-gyeonggang', name: '수도권 전철 경강선 (판교~여주)' }))
    expect(summary).toContain('title="수도권 전철 경강선 (판교~여주)">수도권 전철 경강선 (판교~여주)</span>')
    const plan = parts(render({ id: 'seoul-net3-gangbuk-hoengdan', name: '강북횡단선 (서울 3차 도시철도망 계획안)', status: 'concept' })).summary
    expect(plan).toContain('>강북횡단선 (서울 3차 도시철도망 계획안)</span>')
    expect(plan).toContain('title="강북횡단선 (서울 3차 도시철도망 계획안)"')
  })
  it('drops the repeated mapping badge from every row summary', () => {
    for (const extra of [{ trackSegmentIds: ['part-a'] }, { geometryQuality: 'schematic' as const, geometry: { type: 'LineString' as const, coordinates: [[127, 37], [127.1, 37.1]] as [number, number][] } }, {}]) {
      const { summary } = parts(render(extra))
      for (const label of ['선로 매핑 있음', '개략 위치', '선형 표시', '위치 미확정']) expect(summary).not.toContain(label)
      expect(summary).toContain('검토 노선')
    }
  })

  it('shows only status, mode, station count and the two actions by default', () => {
    const { basic } = parts(render({ trackSegmentIds: ['part-a'] }, null, { stations: [station('a'), station('b'), station('c', null)] }))
    expect(basic).toContain('운영 중, 일반철도, 역 3개')
    expect(basic).toContain('>강조</button>')
    expect(basic).toContain('>이 노선만 보기</button>')
    for (const noisy of ['원천 기관', '노선색:', '전체 구간의 연결과 전수성', '자료 출처', '원천 확인 메모', '선로 매핑 있음']) expect(basic).not.toContain(noisy)
  })

  it('renders no collapsed details, source, color source or note', () => {
    const html = render({ trackSegmentIds: ['part-a'] })
    for (const gone of ['line-more', '자세히', '원천 기관', '노선색:', 'color-source', '원천 확인 메모', '자료 출처', '매핑된 선로']) expect(html).not.toContain(gone)
    expect(parts(html).basic).toContain('운영 중, 일반철도, 역 1개')
    expect(parts(html).basic).toContain('>이 노선만 보기</button>')
  })

  it.each([{ trackSegmentIds: undefined }, { trackSegmentIds: [] }])('keeps an unmapped plan listed without an invented highlight for IDs %j', ({ trackSegmentIds }) => {
    const html = render({ status: 'basic_plan', trackSegmentIds })
    const { basic } = parts(html)
    expect(basic).toContain('지도에 표시할 위치 자료가 없습니다.')
    expect(basic).not.toContain('line-action')
    expect(html).not.toContain('line-more')
    expect(html).not.toContain('선로 매핑 있음')
  })

  it.each(['surveyed', 'schematic'] as const)('keeps the %s geometry highlight without claiming track mapping', geometryQuality => {
    const html = render({ geometryQuality, geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37.1]] } })
    expect(parts(html).basic).toContain('>강조</button>')
    expect(html).not.toContain('선로 매핑 있음')
    expect(html).not.toContain('위치 미확정')
  })

  it('offers solo view for an unmapped line with located stations and says only stations are shown', () => {
    const idle = parts(render({ status: 'concept' }, null, { stations: [station('a')] })).basic
    expect(idle).toContain('>이 노선만 보기</button>')
    expect(idle).not.toContain('>강조</button>')
    const active = render({ status: 'concept' }, null, { stations: [station('a')], soloLineId: line.id })
    expect(parts(active).basic).toContain('>전체 보기</button>')
    expect(parts(active).basic).toContain('선로 매핑이 없어 역만 표시합니다.')
    expect(parts(active).summary).toContain('단독')
  })

  it('preserves the selected mapped-line highlight release action', () => {
    const html = render({ trackSegmentIds: ['part-a'] }, line.id)
    expect(html).toContain('active-line')
    expect(html).toContain('강조 해제')
    expect(html).toContain('aria-pressed="true"')
    expect(html).not.toContain('전체 구간의 연결과 전수성')
  })
})

describe('uniform circular line chips (#79)', () => {
  const chip = (id: string, status: RailLine['status'] = 'operating', name = '노선 원명') => renderToStaticMarkup(<LineChip line={{ id, status, name }}/>)
  it('keeps numbered, official, inferred, neutral and planned color contracts', () => {
    expect(chip('seoul-metro-1')).toContain('>1</span>')
    expect(chip('seoul-metro-1')).toContain(`background-color:${LINE_COLORS['seoul-metro-1'].color}`)
    expect(chip('korail-gyeonggang')).toContain('line-chip official')
    expect(chip('korail-gyeonggang')).toContain(`background-color:${LINE_COLORS['korail-gyeonggang'].color}`)
    expect(chip('korail-gyeongui-seoul-branch')).toContain('line-chip inferred')
    expect(chip('korail-gyeongui-seoul-branch')).toContain('공식색 준용(추정)')
    expect(chip('unknown')).toContain(`border-color:${NEUTRAL_LINE_COLOR.operating}`)
    expect(chip('unknown', 'concept')).toContain('line-chip neutral dashed')
    expect(chip('unknown', 'concept')).toContain(`border-color:${NEUTRAL_LINE_COLOR.planned}`)
    expect(chip('seoul-metro-1', 'construction')).toContain('line-chip badge dashed')
    expect(chip('seoul-metro-1', 'construction')).toContain('background-color:transparent')
    expect(chip('seoul-metro-1', 'construction')).toContain('color:var(--text)')
  })
  it('puts every numbered line name in a circular number badge', () => {
    const numbered = sourceLines.filter(line => /\d+\s*호선/.test(line.name))
    expect(numbered.length).toBeGreaterThan(0)
    for (const line of numbered) {
      const number = /(\d+)\s*호선/.exec(line.name)![1]
      const markup = chip(line.id, line.status, line.name)
      expect(markup, line.id).toContain(`>${number}</span>`)
      expect(markup, line.id).toContain('class="line-chip badge')
      if (line.status !== 'operating') expect(markup, line.id).toContain('color:var(--text)')
    }
  })
  it('renders the inferred Gyeongui Seoul branch at full Gyeongui-Jungang color without a dotted outline', () => {
    const main = chip('korail-gyeongui-jungang-main', 'operating', '경의·중앙선')
    const branch = chip('korail-gyeongui-seoul-branch', 'operating', '경의선 서울역 지선')
    const colorStyle = (html: string) => /style="([^"]+)"/.exec(html)?.[1]
    expect(colorStyle(branch)).toBe(colorStyle(main))
    expect(branch).toContain('line-chip inferred')
    expect(branch).toContain('background-color:#6AC2B3')
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
    expect(css).not.toMatch(/\.line-chip\.inferred\s*\{/)
  })
  it('defines one circular size for every chip without shape-changing overrides', () => {
    const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')
    const base = css.match(/\.line-chip \{([^}]+)\}/)![1]
    expect(base).toContain('width: 22px')
    expect(base).toContain('height: 22px')
    expect(base).toContain('border-radius: 50%')
    const variants = [...css.matchAll(/\.line-chip\.[^{]+\{([^}]+)\}/g)]
    for (const variant of variants) expect(variant[1]).not.toMatch(/(?:^|;)\s*(?:width|height|border-radius)\s*:/)
  })
})

describe('shared feature icon appearance', () => {
  it('uses the common icon tile and official line 2 color for the baseline layer', () => {
    const html = render({})
    expect(html).toMatch(new RegExp(`class="rail-icon heading-tile" style="background-color:${VISUAL_TOKENS.baselineLayer};color:`))
  })
  it('does not show internal source investigation status for draft coverage', () => {
    const html = render({})
    expect(html).not.toMatch(/조사 중|조사 상태/)
  })
})

describe('virtual route legend (#59)', () => {
  const legend = (virtualLineColor?: string) => renderToStaticMarkup(<LayerPanel baseline={baseline} visible={visible} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}} virtualLineColor={virtualLineColor}/>)
  it('follows the chosen route color and defaults to blue', () => {
    expect(legend('#12ab9f')).toMatch(/background-color:#12ab9f"[^>]*><\/span>사용자가 그린 가상 노선/)
    expect(legend()).toMatch(/background-color:#004A85"[^>]*><\/span>사용자가 그린 가상 노선/)
  })
})

describe('rail map legend copy', () => {
  it('uses short user facing copy while keeping linked source credits', () => {
    const html = renderToStaticMarkup(<LayerPanel baseline={baseline} visible={visible} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>)
    expect(html).toContain(`실제 선로 ${baseline.tracks.length.toLocaleString('ko-KR')}구간`)
    expect(html).not.toContain('노선 정보가 없으면 회색으로 표시')
    expect(html).not.toContain('역 원천 좌표가 소속 선로에서')
    expect(html).not.toContain('선로 색은 해당 선로를 쓰는 노선색')
    expect(html).not.toContain('노선 정보가 없으면 회색으로 표시')
    expect(html).toContain(`<p>실제 선로 ${baseline.tracks.length.toLocaleString('ko-KR')}구간</p>`)
    expect(html).not.toContain('OSM 물리 선로')
    expect(html).not.toContain('24,600개 구간')
    expect(html).toContain('© <a href="https://www.openstreetmap.org/copyright"')
    expect(html).toContain('OpenStreetMap contributors</a> · <a href="https://download.geofabrik.de/asia/south-korea.html"')
    expect(html).not.toContain('ODbL')
    expect(html).not.toContain('Geofabrik 추출')
  })

  it('does not show zero tracks while the baseline is loading or unavailable', () => {
    const panel = (input: Baseline) => renderToStaticMarkup(<LayerPanel baseline={input} visible={visible} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}}/> )
    expect(panel({ ...baseline, coverage: null, tracks: [], error: null })).toContain('실제 선로 불러오는 중')
    expect(panel({ ...baseline, tracks: [], error: 'track-segments.json: Failed to fetch' })).toContain('실제 선로 자료를 확인할 수 없습니다')
    expect(panel({ ...baseline, error: 'stations.json: HTTP 500' })).toContain(`실제 선로 ${baseline.tracks.length.toLocaleString('ko-KR')}구간`)
    expect(panel(baseline)).toContain(`실제 선로 ${baseline.tracks.length.toLocaleString('ko-KR')}구간`)
  })
})

describe('layer panel copy spacing (#65)', () => {
  it('keeps sentences apart in the rendered panel text', async () => {
    const { joinedSentences, textOf } = await import('../lib/koreanText')
    for (const extra of [{ trackSegmentIds: ['part-a'] }, { status: 'concept' as const }]) expect(joinedSentences(textOf(render(extra, line.id, { soloLineId: line.id, stations: [station('a')] })))).toEqual([])
  })
})

describe('단독 보기 중 강조 버튼 (#69)', () => {
  const detail = (props: { solo?: boolean; otherSolo?: boolean; active?: boolean }) => renderToStaticMarkup(<LineDetail line={{ ...line, trackSegmentIds: ['part-a'] }} stations={1} mappedStations active={props.active ?? false} solo={props.solo ?? false} otherSolo={props.otherSolo} selectLine={() => {}} setSoloLine={() => {}}/>)
  const emphasisButton = (html: string) => html.match(/<button[^>]*>(?:(?!<\/button>).)*강조(?:(?!<\/button>).)*<\/button>/)![0]
  it('다른 노선이 단독 보기 중이면 강조 버튼을 비활성으로 두고 이유를 title 로 알린다', () => {
    const button = emphasisButton(detail({ otherSolo: true }))
    expect(button).toContain('aria-disabled="true"')
    expect(button).not.toMatch(/\sdisabled/)
    expect(button).toMatch(/aria-describedby="emphasis-note-fixture-line"/)
    expect(detail({ otherSolo: true })).toContain('<p id="emphasis-note-fixture-line" class="line-empty-note">다른 노선만 보는 중에는')
    expect(button).toContain('title="다른 노선만 보는 중에는 강조할 수 없습니다. 전체 보기로 돌아가세요."')
  })
  it('단독 노선 자신의 강조와 전체 보기 버튼은 그대로 쓸 수 있다', () => {
    const html = detail({ solo: true })
    expect(emphasisButton(html)).not.toContain('aria-disabled')
    expect(html).toContain('>전체 보기</button>')
    expect(html).not.toContain('aria-disabled')
  })
  it('단독 보기가 없으면 모든 버튼이 활성이고, 이미 강조된 노선의 해제는 막지 않는다', () => {
    expect(detail({})).not.toContain('aria-disabled')
    expect(emphasisButton(detail({ otherSolo: true, active: true }))).not.toContain('aria-disabled')
  })
  it('패널에서 단독 노선이 아닌 노선만 강조 버튼이 비활성이다', () => {
    const other = { ...line, id: 'other-line', name: '다른 노선', trackSegmentIds: ['part-b'] }
    const html = renderToStaticMarkup(<LayerPanel baseline={{ ...baseline, lines: [{ ...line, trackSegmentIds: ['part-a'] }, other], stations: [station('a'), { ...station('b'), lineIds: [other.id] }] }} visible={visible} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}} soloLineId={line.id} setSoloLine={() => {}}/>)
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(1)
  })
})
