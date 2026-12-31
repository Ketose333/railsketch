// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { LINE_COLORS } from '../config'
import { contrastRatio, contrastTextColor } from '../lib/colorContrast'
import { bindThemeToggle } from './main'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const html = read('../../data-sources.html')
const data = (name: string) => JSON.parse(read(`../../public/data/${name}.json`))
const hrefs = new Set([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1].replace(/&amp;/g, '&')))
const text = html.replace(/<(script|style|svg)[^>]*>[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const callout = html.match(/<aside class="callout"[\s\S]*?<\/aside>/)?.[0] ?? ''
const officialSources: [string, string, string][] = [
  ['서울교통공사', '15099316', '2025-08-14'], ['인천교통공사', '15083751', '2026-06-30'],
  ['국가철도공단', '15041300', '2026-06-30'], ['국가철도공단', '15041301', '2025-12-30'], ['국가철도공단', '15041302', '2026-06-30'], ['국가철도공단', '15041303', '2026-06-30'],
  ['국가철도공단', '15041304', '2026-06-30'], ['국가철도공단', '15041305', '2026-06-30'], ['국가철도공단', '15041306', '2026-06-30'], ['국가철도공단', '15041334', '2026-06-30'],
  ['국가철도공단', '15041335', '2026-06-30'], ['국가철도공단', '15041333', '2026-06-30'], ['국가철도공단', '15041337', '2026-06-30'], ['국가철도공단', '15041325', '2026-06-30'],
  ['국가철도공단', '15041326', '2026-06-30'], ['국가철도공단', '15041331', '2026-06-30'], ['국가철도공단', '15041332', '2026-06-30'], ['국가철도공단', '15041483', '2026-06-30'],
  ['국가철도공단', '15041486', '2026-06-30'], ['국가철도공단', '15041487', '2025-06-30'], ['국가철도공단', '15067652', '2025-07-11'], ['한국철도공사', '15127532', '2024-04-01'],
]

describe('data sources page', () => {
  it('keeps the official dataset source links and dates in a compact disclosure', () => {
    expect(html).toContain('<details class="source-records">')
    expect(text).toContain('공공데이터포털의 22개 역 위치 자료')
    expect(text).toContain('2026-12-31 확인 당시 이용허락범위')
    for (const [org, id, date] of officialSources) {
      const row = html.match(new RegExp(`<li><a href="https://www\\.data\\.go\\.kr/data/${id}/fileData\\.do">[\\s\\S]*?</li>`))?.[0]
      expect(row, id).toBeTruthy()
      expect(row).toContain(`${org} 자료 ${id}`)
      expect(row).toContain(`기준일 ${date}`)
      expect(row).toContain('이용허락 제한 없음')
    }
  })
  it('keeps core OSM, basemap, license and downloadable data links', () => {
    const essentialLinks = [
      'data/coverage.json', 'data/rail-lines.json', 'data/stations.json', 'data/track-segments.json', 'data/roads/index.json',
      'https://download.geofabrik.de/asia/south-korea.html', 'https://opendatacommons.org/licenses/odbl/1-0/',
      'https://openfreemap.org/', 'https://openmaptiles.org/', 'https://www.openstreetmap.org/copyright',
      'https://info.korail.com/info/selectBbsNttView.do?bbsNo=199&key=911&nttNo=25904', 'https://www.kr.or.kr/boardCnts/view.do?boardID=52&boardSeq=1123252', 'https://www.humetro.busan.kr/homepage/cyberstation/map.do',
    ]
    for (const link of essentialLinks) expect(hrefs.has(link), link).toBe(true)
    expect(text).toContain('ODbL 1.0')
    expect(text).toContain('Geofabrik 대한민국 추출 2026-12-30')
    expect(text).toContain('자료 묶음 기준일 2026-12-31')
    expect(text).toContain('중앙선 KTX-이음은 2025-12-30부터 북울산역에 하루 4회 추가 정차합니다')
    expect(text).toContain('2026-12-31부터 운행하는 동해선 광역전철 태화강~북울산 연장')
  })
  it('keeps the verified Gyeongju name and Bukulsan station identity with their sources', () => {
    const stations = data('stations') as { id: string; name: string; lineIds: string[]; coordinate: [number, number] | null; nameSourceUrl?: string; nameSourceDate?: string }[]
    const gyeongju = stations.find(station => station.name === '경주역' && station.lineIds.includes('kr-gyeongbu-high-speed'))
    expect(gyeongju?.id).toBe('kr15067652-kr-gyeongbu-high-speed-신경주')
    expect(gyeongju?.coordinate).toEqual([129.138925, 35.798341])
    expect(gyeongju?.nameSourceUrl).toContain('nttNo=25904')
    expect(stations.some(station => station.name === '신경주')).toBe(false)

    const bukulsan = stations.find(station => station.name === '북울산역')
    expect(bukulsan?.id).toBe('osm-korail-donghae-line-way-1289575589')
    expect(bukulsan?.lineIds).toEqual(['korail-donghae-line'])
    expect(bukulsan?.coordinate).toEqual([129.371775, 35.614725])
    expect(bukulsan?.nameSourceUrl).toContain('nttNo=25904')
    expect(bukulsan?.nameSourceDate).toBe('2025-12-15')
    const metro = stations.find(station => station.name === '북울산')
    expect(metro?.lineIds).toEqual(['korail-donghae-metro'])
    expect(metro?.nameSourceDate).toBe('2026-12-30')
  })
  it('shows bundle counts as data-item totals rather than service totals', () => {
    const fmt = (value: number) => value.toLocaleString('en-US')
    expect(text).toContain(`${fmt(data('rail-lines').length)}개 노선 항목`)
    expect(text).toContain(`${fmt(data('stations').length)}개 역`)
    expect(text).toContain(`${fmt(data('track-segments').length)}개 선로 구간`)
    expect(text).toContain('실제 운행 서비스 개수나 전수성을 뜻하지 않습니다')
    expect(data('coverage').completeness).toBe('draft')
  })
  it('states practical accuracy, scope and local-work limitations', () => {
    for (const limit of ['좌표와 노선 소속이 불확실', '2차원 도형 비교', 'OSM 건물 외곽을 포함하되 원천 누락과 좌표 오차', '현재 브라우저에 저장되니', 'JSON으로 백업하세요']) expect(callout + text).toContain(limit)
    expect(text).not.toMatch(/조사 중|\bdraft\b/i)
    expect(callout).toContain('<p class="callout-copy">')
    expect(callout).not.toMatch(/<br|<ul|<ol/)
    expect(text).toContain('공식 역 위치 자료 22종: 링크와 각 자료의 기준일')
    expect(text).toContain('현장 측량이나 공식 시설 원장을 대체하지 않으며')
    expect(text).toContain('전수 도로망이 아닙니다')
    expect(text).toContain('최신 고시 반영을 보장하지 않습니다')
    expect(text).not.toMatch(/Pretendard|서울남산체|WOFF2|서체/)
  })
  it('uses the shared official line palette for source-category tiles in both themes', () => {
    const theme = read('../../src/theme.css')
    const sourceCss = read('./sources.css')
    const colors = [LINE_COLORS['seoul-metro-1'].color, LINE_COLORS['seoul-metro-2'].color, LINE_COLORS['seoul-metro-3'].color]
    for (const [index, token] of ['--rail-line-1', '--rail-line-2', '--rail-line-3'].entries()) {
      const color = colors[index]
      expect(theme).toContain(`${token}: ${color}`)
      expect(sourceCss).toContain(`background: var(${token}-surface)`)
    }
    const chipStyles = ['.cat-chip.tone-blue { color: var(--on-cat); background: var(--rail-line-1-surface); }', '.cat-chip.tone-green { color: var(--on-cat); background: var(--rail-line-2-surface); }', '.cat-chip.tone-amber { color: var(--on-cat); background: var(--rail-line-3-surface); }']
    for (const [index, foreground] of ['#ffffff', '#ffffff', '#ffffff'].entries()) {
      expect(sourceCss).toContain(chipStyles[index])
      const surface = ['#004A85', '#007D35', '#B94F00'][index]
      expect(theme).toContain(`--rail-line-${index + 1}-surface: ${surface}`)
      expect(contrastTextColor(surface)).toBe(foreground)
      expect(contrastRatio(foreground, surface)).toBeGreaterThanOrEqual(4.5)
    }
    expect(sourceCss).toMatch(/\.sources-mark\s*\{[^}]*background:\s*var\(--rail-line-1\)/)
  })
  it('drops beta naming and keeps navigation to home and editor', () => {
    expect(html).not.toMatch(/베타|beta/i)
    expect(hrefs.has('/')).toBe(true)
    expect(hrefs.has('/editor')).toBe(true)
    expect(html).toContain('<script type="module" src="/src/sources/main.ts"></script>')
  })
  it('toggles and stores the shared theme', () => {
    localStorage.clear()
    const button = document.createElement('button')
    const root = document.createElement('div')
    bindThemeToggle(button, root)
    expect(root.dataset.theme).toBe('dark')
    expect(button.getAttribute('aria-label')).toBe('라이트 모드로 전환')
    button.click()
    expect(root.dataset.theme).toBe('light')
    expect(localStorage.getItem('railsketchTheme')).toBe('light')
    expect(button.getAttribute('aria-label')).toBe('다크 모드로 전환')
  })
})
