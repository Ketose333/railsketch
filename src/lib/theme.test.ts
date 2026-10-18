import { describe, expect, it, vi } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
import { createExpression, featureFilter, type FilterSpecification } from '@maplibre/maplibre-gl-style-spec'
import { blankStyle, DEFAULT_THEME, fetchMapStyle, loadTheme, MAP_STYLE_URL, saveTheme, THEME_STORAGE_KEY, transformMapStyle } from './theme'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial }
  return { getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => { data[key] = value }, data }
}

describe('theme persistence', () => {
  it('defaults to dark when nothing is stored', () => {
    expect(DEFAULT_THEME).toBe('dark')
    expect(loadTheme(memoryStorage())).toBe('dark')
    expect(loadTheme(null)).toBe('dark')
  })

  it('round-trips the chosen theme', () => {
    const storage = memoryStorage()
    expect(saveTheme('light', storage)).toBe(true)
    expect(storage.data[THEME_STORAGE_KEY]).toBe('light')
    expect(loadTheme(storage)).toBe('light')
  })

  it('ignores unknown stored values', () => {
    expect(loadTheme(memoryStorage({ [THEME_STORAGE_KEY]: 'sepia' }))).toBe('dark')
  })

  it('survives storage that throws (private mode, blocked site data)', () => {
    const broken = { getItem: () => { throw Error('blocked') }, setItem: () => { throw Error('quota') } }
    expect(loadTheme(broken)).toBe('dark')
    expect(saveTheme('light', broken)).toBe(false)
  })
})

const sampleStyle = (): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': 'rgb(12,12,12)' } },
    { id: 'water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': 'rgb(27,27,29)' } },
    { id: 'railway', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', paint: { 'line-color': 'rgb(35,35,35)' } },
    { id: 'road_shield', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', layout: { 'text-field': '{ref}' } },
    { id: 'place_city', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': '{name:latin}' }, paint: { 'text-color': 'rgb(101,101,101)' } },
  ],
})
type Loose = { paint: Record<string, unknown>; layout: Record<string, unknown>; filter?: FilterSpecification }
const layer = (style: StyleSpecification, id: string) => style.layers.find(item => item.id === id) as unknown as Loose

const OFM_SPRITE = 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm'
const PLACE_IDS = ['place_town', 'place_city', 'place_city_large'] as const
// Relevant entry verified from https://tiles.openfreemap.org/sprites/ofm_f384/ofm.json (2026-10-18).
const OFM_PLACE_IMAGES = { circle_11: { height: 15, pixelRatio: 1, width: 15, x: 327, y: 169 } }
const placeStyle = (): StyleSpecification => ({
  version: 8, sprite: OFM_SPRITE, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { openmaptiles: { type: 'vector', tiles: ['https://example.com/{z}/{x}/{y}.pbf'], attribution: '© OpenStreetMap contributors' } },
  layers: PLACE_IDS.map(id => ({ id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'place',
    layout: { 'icon-image': ['step', ['zoom'], 'circle-11', 9, ''], 'icon-size': .4, 'icon-allow-overlap': true, 'text-field': ['get', 'name'], 'text-size': 12 },
    paint: { 'icon-opacity': .8, 'text-opacity': .9 },
  })),
})
function evaluateIcon(expression: unknown, zoom: number): string {
  const parsed = createExpression(expression, 'layout.icon-image')
  expect(parsed.result).toBe('success')
  if (parsed.result !== 'success') throw Error('테스트 아이콘 표현식을 평가할 수 없습니다.')
  return parsed.value.evaluate({ zoom }) as string
}

describe('transformMapStyle', () => {
  it.each(['dark', 'light'] as const)('uses the catalogued low-zoom place marker and keeps its zoom cutoff in %s', theme => {
    const input = placeStyle(), before = JSON.stringify(input)
    const style = transformMapStyle(input, theme)
    for (const id of PLACE_IDS) {
      const current = layer(style, id), original = layer(input, id)
      const lowZoomIcon = evaluateIcon(current.layout['icon-image'], 8)
      expect(lowZoomIcon).toBe('circle_11')
      expect(OFM_PLACE_IMAGES).toHaveProperty(lowZoomIcon)
      expect(evaluateIcon(current.layout['icon-image'], 9)).toBe('')
      expect(current.layout).toEqual({ ...original.layout, 'icon-image': ['step', ['zoom'], 'circle_11', 9, ''], 'text-field': ['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']] })
      expect(current.paint['icon-opacity']).toBe(.8)
      expect(current.paint['text-opacity']).toBe(.9)
    }
    expect(style.sprite).toBe(input.sprite)
    expect(style.sources).toEqual(input.sources)
    expect(style.glyphs).toBe(input.glyphs)
    expect(JSON.stringify(input)).toBe(before)
  })

  it.each([{ sprite: undefined }, { sprite: 'https://example.com/other-sprite' }, { sprite: [{ id: 'other', url: OFM_SPRITE }] }])('keeps place icons for a different sprite definition: $sprite', ({ sprite }) => {
    const input = { ...placeStyle(), sprite } as StyleSpecification
    for (const theme of ['dark', 'light'] as const) {
      const style = transformMapStyle(input, theme)
      for (const id of PLACE_IDS) expect(layer(style, id).layout['icon-image']).toEqual(layer(input, id).layout['icon-image'])
      expect(style.sprite).toEqual(sprite)
    }
  })

  it('preserves other layer icons, already valid place markers and styles without place markers', () => {
    const input = placeStyle()
    input.layers.push({ id: 'poi-marker', type: 'symbol', source: 'openmaptiles', layout: { 'icon-image': ['step', ['zoom'], 'circle-11', 9, ''] } })
    layer(input, 'place_town').layout['icon-image'] = 'hospital_11'
    layer(input, 'place_city').layout['icon-image'] = ['step', ['zoom'], 'circle_11', 9, '']
    delete layer(input, 'place_city_large').layout['icon-image']
    const before = JSON.stringify(input)
    for (const theme of ['dark', 'light'] as const) {
      const style = transformMapStyle(input, theme)
      for (const id of [...PLACE_IDS, 'poi-marker']) expect(layer(style, id).layout['icon-image']).toEqual(layer(input, id).layout['icon-image'])
      const positron = { ...sampleStyle(), sprite: OFM_SPRITE }
      expect(layer(transformMapStyle(positron, theme), 'place_city').layout['icon-image']).toBeUndefined()
    }
    expect(JSON.stringify(input)).toBe(before)
  })

  it.each(['dark', 'light'] as const)('uses a visible solid forest fill instead of the missing OpenFreeMap sprite in %s', theme => {
    const input: StyleSpecification = { ...sampleStyle(), sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm', layers: [
      { id: 'landcover_wood', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'wood'], paint: { 'fill-color': '#dce0dc', 'fill-opacity': .4, 'fill-pattern': 'wood-pattern' } },
      { id: 'other-pattern', type: 'fill', source: 'openmaptiles', paint: { 'fill-pattern': 'available-pattern' } },
    ] }
    const before = JSON.stringify(input), style = transformMapStyle(input, theme)
    expect(layer(style, 'landcover_wood').paint['fill-pattern']).toBeUndefined()
    expect(layer(style, 'landcover_wood').paint['fill-color']).toBe(theme === 'dark' ? '#141c1f' : '#dce0dc')
    expect(layer(style, 'landcover_wood').paint['fill-opacity']).toBe(.4)
    expect(style.layers[0]).toMatchObject({ filter: layer(input, 'landcover_wood').filter, source: 'openmaptiles', 'source-layer': 'landcover' })
    expect(layer(style, 'other-pattern').paint['fill-pattern']).toBe('available-pattern')
    expect(style.sprite).toBe(input.sprite)
    expect(JSON.stringify(input)).toBe(before)
  })

  it.each(['highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us'])('keeps %s road shields and safely rejects missing or nonnumeric ref lengths', id => {
    const networks = id === 'highway-shield-non-us' ? ['us-highway', 'us-interstate', 'us-state'] : id === 'highway-shield-us-interstate' ? ['us-interstate'] : ['us-highway', 'us-state']
    const filter: FilterSpecification = ['all', ['<=', ['get', 'ref_length'], 6], ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false], ['match', ['get', 'network'], networks, id !== 'highway-shield-non-us', id === 'highway-shield-non-us']]
    const input: StyleSpecification = { ...sampleStyle(), layers: [{ id, type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', filter, layout: { 'text-field': ['to-string', ['get', 'ref']], 'icon-image': ['concat', 'road_', ['get', 'ref_length']] } }] }
    const before = JSON.stringify(input)
    for (const theme of ['dark', 'light'] as const) {
      const style = transformMapStyle(input, theme)
      const evaluate = featureFilter(layer(style, id).filter, `layers.${id}.filter`).filter
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        const network = id === 'highway-shield-non-us' ? 'kr-national' : networks[0]
        for (const properties of [{ network }, { network, ref_length: null }, { network, ref_length: '3' }, { network, ref_length: 'invalid' }]) expect(evaluate({ zoom: 13 }, { type: 2, properties }), JSON.stringify(properties)).toBe(false)
        for (const ref_length of [1, 3, 6]) expect(evaluate({ zoom: 13 }, { type: 2, properties: { network, ref_length, ref: '123' } })).toBe(true)
        expect(evaluate({ zoom: 13 }, { type: 2, properties: { network, ref_length: 7 } })).toBe(false)
        expect(evaluate({ zoom: 13 }, { type: 2, properties: { network: id === 'highway-shield-non-us' ? 'us-interstate' : 'kr-national', ref_length: 2 } })).toBe(false)
        expect(evaluate({ zoom: 13 }, { type: 1, properties: { network, ref_length: 2 } })).toBe(false)
        expect(warn).not.toHaveBeenCalled()
        expect(layer(style, id).layout).toEqual(layer(input, id).layout)
      } finally { warn.mockRestore() }
    }
    expect(JSON.stringify(input)).toBe(before)
  })

  it('repaints the neutral dark style with navy-grey tones', () => {
    const style = transformMapStyle(sampleStyle(), 'dark')
    expect(layer(style, 'background').paint['background-color']).toBe('#12151c')
    expect(layer(style, 'water').paint['fill-color']).toBe('#0b1624')
    expect(layer(style, 'place_city').paint['text-color']).toBe('#5f6878')
  })

  it('prefers Korean place names and leaves the input untouched', () => {
    const input = sampleStyle()
    const style = transformMapStyle(input, 'light')
    expect(layer(style, 'place_city').layout['text-field']).toEqual(['coalesce', ['get', 'name:ko'], ['get', 'name:nonlatin'], ['get', 'name']])
    expect(layer(input, 'place_city').layout['text-field']).toBe('{name:latin}')
    expect(layer(input, 'background').paint['background-color']).toBe('rgb(12,12,12)')
    expect(layer(style, 'road_shield').layout['text-field']).toBe('{ref}')
  })

  it('fades background railways in light mode so baseline lines stand out', () => {
    expect(layer(transformMapStyle(sampleStyle(), 'light'), 'railway').paint['line-opacity']).toBe(0.35)
  })

  it('provides a glyph-free blank style per theme', () => {
    expect(blankStyle('light').layers).toHaveLength(1)
    expect(blankStyle('dark').glyphs).toContain('/fonts/{fontstack}/{range}.pbf')
  })
})

describe('fetchMapStyle', () => {
  it('requests the OpenFreeMap style for the theme and transforms it', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify(sampleStyle()), { status: 200 }))
    const style = await fetchMapStyle('dark', fetcher as unknown as typeof fetch)
    expect(fetcher).toHaveBeenCalledWith(MAP_STYLE_URL.dark)
    expect(MAP_STYLE_URL.dark).toBe('https://tiles.openfreemap.org/styles/dark')
    expect(layer(style, 'background').paint['background-color']).toBe('#12151c')
  })

  it('rejects on HTTP errors', async () => {
    const fetcher = vi.fn(async () => new Response('', { status: 503 }))
    await expect(fetchMapStyle('light', fetcher as unknown as typeof fetch)).rejects.toThrow('503')
  })
})
