import { describe, expect, it, vi } from 'vitest'
import type { StyleSpecification } from 'maplibre-gl'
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
type Loose = { paint: Record<string, unknown>; layout: Record<string, unknown> }
const layer = (style: StyleSpecification, id: string) => style.layers.find(item => item.id === id) as unknown as Loose

describe('transformMapStyle', () => {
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
