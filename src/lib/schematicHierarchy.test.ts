// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import type { ScenarioRoute } from '../types'
import { cardLayout } from './routeImage'
import { schematicLayout } from './schematicLayout'
import { drawSchematicCard } from './schematicImage'
import { networkSchematicLayout } from './networkSchematic'
import { drawNetworkSchematicCard } from './networkSchematicImage'
import { SvgScene } from './svgScene'

const route: ScenarioRoute = { id: 'r', name: '도심선', color: '#0054a6', geometry: { type: 'LineString', coordinates: [[127, 37], [127.1, 37]] }, stations: [
  { id: 'a', name: '보통역', coordinate: [127, 37], along: { segment: 0, t: 0 } },
  { id: 'b', name: '공유역', coordinate: [127.05, 37], along: { segment: 0, t: .5 }, interchangeId: 'hub' },
  { id: 'c', name: '마지막', coordinate: [127.1, 37], along: { segment: 0, t: 1 } },
] }
const other: ScenarioRoute = { id: 'q', name: '남북선', color: '#e12a2a', geometry: { type: 'LineString', coordinates: [[127.05, 37], [127.05, 37.05]] }, stations: [
  { ...route.stations[1], id: 'q0' }, { id: 'q1', name: '북쪽역', coordinate: [127.05, 37.05], along: { segment: 0, t: 1 } },
] }
const baseline = { stations: [], lines: [] }
const width = (text: string, size: number, weight = 700) => [...text].length * size * (weight === 500 ? .5 : .7)
function measurement() {
  const ctx = { font: '', textBaseline: 'alphabetic', textAlign: 'left', measureText(text: string) {
    const [weight, size] = ctx.font.split(' '), value = width(text, parseFloat(size), Number(weight))
    return { width: value, actualBoundingBoxLeft: 0, actualBoundingBoxRight: value, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 3 }
  } }
  return ctx as unknown as CanvasRenderingContext2D
}
const parse = (scene: SvgScene) => new DOMParser().parseFromString(scene.serialize(), 'image/svg+xml')
const ringsAt = (doc: Document, point: { x: number; y: number }) => [...doc.querySelectorAll('circle')].filter(item => Math.abs(Number(item.getAttribute('cx')) - point.x) < 1e-5 && Math.abs(Number(item.getAttribute('cy')) - point.y) < 1e-5)

describe('schematic station hierarchy (#71)', () => {
  for (const network of [false, true]) for (const theme of ['light', 'dark'] as const) {
    it(`${network ? 'network' : 'single'} measures and renders regular 500 / interchange 700 with white symbols (${theme})`, () => {
      const calls: { text: string; weight: number | undefined }[] = [], card = cardLayout(1200, 675)
      const measure = (text: string, size: number, weight?: number) => { calls.push({ text, weight }); return width(text, size, weight) }
      const scene = new SvgScene({ width: 1200, height: 675 }, measurement())
      let ordinary: { x: number; y: number; label: { width: number } }, interchange: { x: number; y: number }
      if (network) {
        const diagram = networkSchematicLayout([route, other], baseline, card.map, card.labelSize, measure)
        ordinary = diagram.nodes.find(node => node.name === '보통역')!; interchange = diagram.nodes.find(node => node.name === '공유역')!
        drawNetworkSchematicCard(scene.context, card, { routeName: '전체망', color: route.color!, stationCount: 4, lengthKm: 1 }, theme, diagram, [])
      } else {
        const diagram = schematicLayout(route, baseline, card.map, card.labelSize, measure)
        ordinary = diagram.stops[0]; interchange = diagram.stops[1]
        drawSchematicCard(scene.context, card, { routeName: route.name, color: route.color!, stationCount: 3, lengthKm: 1 }, theme, diagram)
      }
      const doc = parse(scene), regular = [...doc.querySelectorAll('text')].find(item => item.textContent === '보통역')!, transfer = [...doc.querySelectorAll('text')].find(item => item.textContent === '공유역')!
      expect(calls).toContainEqual({ text: '보통역', weight: 500 })
      expect(calls).toContainEqual({ text: '공유역', weight: 700 })
      expect(ordinary.label.width).toBe(Math.ceil(width('보통역', card.labelSize, 500)))
      expect(regular.getAttribute('font-weight')).toBe('500'); expect(transfer.getAttribute('font-weight')).toBe('700')
      const normalRings = ringsAt(doc, ordinary), transferRings = ringsAt(doc, interchange)
      expect(normalRings.some(item => item.getAttribute('fill') === '#ffffff')).toBe(true)
      expect(normalRings.filter(item => item.getAttribute('stroke') !== 'none').map(item => item.getAttribute('stroke'))).toEqual([route.color])
      expect(transferRings.some(item => item.getAttribute('fill') === '#ffffff')).toBe(true)
      expect(transferRings.some(item => item.getAttribute('stroke') === '#000000')).toBe(true)
    })
  }
})
