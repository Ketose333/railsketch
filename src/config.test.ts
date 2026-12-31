import { describe, expect, it } from 'vitest'
import railLines from '../public/data/rail-lines.json'
import { isOfficialColor, LINE_COLORS, lineColor, NEUTRAL_LINE_COLOR, VIRTUAL_LINE_COLOR, VISUAL_TOKENS } from './config'

describe('LINE_COLORS', () => {
  it('keeps feature icons on the same sourced rail colour tokens', () => {
    expect(VISUAL_TOKENS.virtualLine).toBe(VIRTUAL_LINE_COLOR)
    expect(VISUAL_TOKENS.virtualLine).toBe(LINE_COLORS['seoul-metro-1'].color)
    expect(VISUAL_TOKENS.virtualIcon).toBe(LINE_COLORS['seoul-metro-1'].color)
    expect(VISUAL_TOKENS.baselineLayer).toBe(LINE_COLORS['seoul-metro-1'].color)
    expect(VISUAL_TOKENS.baselineLayer).toBe(VISUAL_TOKENS.virtualIcon)
    expect(VISUAL_TOKENS.seoulMetro1).toBe(LINE_COLORS['seoul-metro-1'].color)
    expect(VISUAL_TOKENS.seoulMetro2).toBe(LINE_COLORS['seoul-metro-2'].color)
    expect(VISUAL_TOKENS.seoulMetro3).toBe(LINE_COLORS['seoul-metro-3'].color)
  })
  it('uses one sourced GTX-A colour for the separate north and south services', () => {
    const north = LINE_COLORS['gtx-a-north'], south = LINE_COLORS['gtx-a-suseo-dongtan']
    expect(south.color).toBe(north.color)
    expect(south.source).toBe(north.source)
    expect(isOfficialColor('gtx-a-suseo-dongtan')).toBe(true)
    expect(LINE_COLORS['gtx-a-seoul-south-link']).toBeUndefined()
  })
  it('only refers to rail line ids that exist in the baseline data', () => {
    const ids = new Set(railLines.map(line => line.id))
    for (const id of Object.keys(LINE_COLORS)) expect(ids.has(id), id).toBe(true)
  })

  it('records a hex colour and an official https source for every entry', () => {
    const officialSourceHosts = new Set([
      'news.seoul.go.kr', 'www.gtx-a.com', 'www.djtc.kr', 'www.airport.kr', 'www.grtc.co.kr', 'www.dtro.or.kr',
      'www2.humetro.busan.kr', 'www.humetro.busan.kr', 'www.bglrt.com', 'info.korail.com',
    ])
    for (const [id, entry] of Object.entries(LINE_COLORS)) {
      expect(entry.color, id).toMatch(/^#[0-9A-F]{6}$/)
      const source = new URL(entry.source)
      expect(source.protocol, id).toBe('https:')
      expect(officialSourceHosts.has(source.hostname), id).toBe(true)
      expect(entry.sourceNote, id).not.toBe('')
    }
  })

  it('uses the Seoul city published RGB values for lines 1-6 with numbered badges', () => {
    expect(LINE_COLORS['seoul-metro-1']).toMatchObject({ color: '#004A85', badge: '1' })
    expect(LINE_COLORS['seoul-metro-2']).toMatchObject({ color: '#00A23F', badge: '2' })
    expect(LINE_COLORS['seoul-metro-4']).toMatchObject({ color: '#009BCE', badge: '4' })
  })

  it('keeps the 15 previously verified operating line colours', () => {
    const verified = {
      'seoul-metro-7': '#6E7E31', 'seoul-metro-8': '#D11D70', 'seoul-metro-9': '#A49D87',
      'korail-suin-bundang': '#ECA300', shinbundang: '#B81B30', 'incheon-metro-1': '#B4C7E7',
      'ui-sinseol': '#BACC50', sillim: '#5E7DBB', 'uijeongbu-lrt': '#F0831E',
      'yongin-everline': '#44A436', 'incheon-metro-2': '#F4A462', 'gimpo-goldline': '#957326',
      'korail-gyeongchun': '#007A62', 'korail-gyeonggang': '#0B318F', 'korail-seohae': '#5EAC41',
    }
    for (const [id, color] of Object.entries(verified)) {
      expect(LINE_COLORS[id].color, id).toBe(color)
      expect(isOfficialColor(id), id).toBe(true)
      expect(railLines.find(line => line.id === id)?.status, id).toBe('operating')
    }
  })

  it('uses operator route-map colours for nationwide metro and commuter lines', () => {
    const verified = {
      'incheon-airport-maglev': '#FFAE43',
      'gwangju-metro-1': '#009088',
      'daegu-metro-1': '#FF1658', 'daegu-metro-2': '#01B695', 'daegu-metro-3': '#FEC100',
      'busan-metro-1': '#F39801', 'busan-metro-2': '#B7D45E', 'busan-metro-3': '#DDA62F', 'busan-metro-4': '#7891C7',
      'yangsan-line': '#59C3B8', 'busan-gimhae-lrt': '#863CB5', 'korail-donghae-metro': '#005BAC', 'korail-daegyeong': '#0065B3',
    }
    for (const [id, color] of Object.entries(verified)) {
      expect(LINE_COLORS[id].color, id).toBe(color)
      expect(isOfficialColor(id), id).toBe(true)
      expect(railLines.find(line => line.id === id)?.status, id).toBe('operating')
      expect(lineColor({ id, status: 'operating' }), id).toBe(color)
    }
  })

  it('does not claim official colours for unverified lines', () => {
    for (const id of ['korail-gyeongbu', 'korail-ktx-gyeongbu-seoul', 'gtx-b-seoul', 'gtx-d-seoul-concept']) expect(isOfficialColor(id), id).toBe(false)
    expect(isOfficialColor('toString')).toBe(false)
  })

  it('does not assign a colour to the GTX-A south extension (source does not name it)', () => {
    expect(LINE_COLORS['gtx-a-seoul-south-link']).toBeUndefined()
    expect(isOfficialColor('gtx-a-north')).toBe(true)
  })

  it('marks the Gyeongui Seoul Station branch colour as inferred, not official', () => {
    const branch = LINE_COLORS['korail-gyeongui-seoul-branch']
    expect(branch.inferred).toBe(true)
    expect(branch.sourceNote).toContain('준용(추정)')
    expect(isOfficialColor('korail-gyeongui-seoul-branch')).toBe(false)
    expect(isOfficialColor('korail-gyeongui-jungang-main')).toBe(true)
    expect(Object.entries(LINE_COLORS).filter(([, entry]) => entry.inferred).map(([id]) => id)).toEqual(['korail-gyeongui-line', 'korail-gyeongui-seoul-branch', 'daejeon-metro-1'])
  })

  it('uses one sourced GTX-A colour for the separate north and south services', () => {
    const north = LINE_COLORS['gtx-a-north'], south = LINE_COLORS['gtx-a-suseo-dongtan']
    expect(south.color).toBe(north.color)
    expect(south.source).toBe(north.source)
    expect(south.sourceNote).toContain('연속 운행 여부와 별개')
    expect(isOfficialColor('gtx-a-suseo-dongtan')).toBe(true)
    expect(LINE_COLORS['gtx-a-seoul-south-link']).toBeUndefined()
  })

  it('draws the Gyeongui facility and both Gyeongui services in the Gyeongui-Jungang colour', () => {
    const main = LINE_COLORS['korail-gyeongui-jungang-main']
    for (const id of ['korail-gyeongui-line', 'korail-gyeongui-seoul-branch']) {
      expect(LINE_COLORS[id].color, id).toBe(main.color)
      expect(isOfficialColor(id), id).toBe(false)
    }
  })

  it('colours Daejeon line 1 with the operator CI green as an inferred, not official, colour', () => {
    expect(LINE_COLORS['daejeon-metro-1']).toMatchObject({ color: '#0BA13B', inferred: true })
    expect(LINE_COLORS['daejeon-metro-1'].sourceNote).toContain('원문 미확인')
    expect(lineColor({ id: 'daejeon-metro-1', status: 'operating' })).toBe('#0BA13B')
  })

  it('gives every coloured line of one serviceId the same colour', () => {
    const byService = new Map<string, Set<string>>()
    for (const line of railLines as { id: string; status: string; serviceId?: string }[]) {
      if (!line.serviceId || !LINE_COLORS[line.id]) continue
      byService.set(line.serviceId, (byService.get(line.serviceId) ?? new Set()).add(lineColor(line as never)))
    }
    for (const [service, colors] of byService) expect(colors.size, service).toBe(1)
    const gtxA = (railLines as { id: string; serviceId?: string }[]).filter(line => line.serviceId === 'gtx-a').map(line => line.id)
    expect(gtxA.sort()).toEqual(['gtx-a-north', 'gtx-a-suseo-dongtan'])
  })
})

describe('lineColor', () => {
  it('returns the official colour when known', () => {
    expect(lineColor({ id: 'arex-airport-railroad', status: 'operating' })).toBe('#0079AC')
  })

  it('falls back to a status-based neutral colour', () => {
    expect(lineColor({ id: 'korail-gyeongbu', status: 'operating' })).toBe(NEUTRAL_LINE_COLOR.operating)
    expect(lineColor({ id: 'gtx-b-seoul', status: 'construction' })).toBe(NEUTRAL_LINE_COLOR.planned)
  })

  it('uses the official line 1 color for virtual line defaults and feature icons', () => {
    expect(VIRTUAL_LINE_COLOR).toBe(LINE_COLORS['seoul-metro-1'].color)
    expect(VISUAL_TOKENS.baselineLayer).toBe(VIRTUAL_LINE_COLOR)
    expect(VISUAL_TOKENS.virtualIcon).toBe(VIRTUAL_LINE_COLOR)
  })
})
