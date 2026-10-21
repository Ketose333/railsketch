import { describe, expect, it } from 'vitest'
import type { NetworkSchematicLayout, NetworkStop } from './networkSchematic'
import { drawNetworkSchematicCard } from './networkSchematicImage'
import { cardLayout, type Rect } from './routeImage'
import { SvgScene } from './svgScene'

const color = '#e1242a'
const farLabel = { x: 800, y: 440, width: 30, height: 20 }
const stop = (id: string, x: number, y: number, label: Rect): NetworkStop => ({
  id, x, y, name: id, coordinate: [127, 37], stations: [{ id, name: id, coordinate: [127, 37] }],
  routeIds: ['a'], cell: { x: 0, y: 0, width: 1200, height: 675 }, label, labelSide: 'below', badges: [],
})
function diagram(): NetworkSchematicLayout {
  return {
    nodes: [stop('start', 100, 300, { x: 80, y: 330, width: 40, height: 20 }), stop('end', 400, 500, { x: 420, y: 490, width: 40, height: 20 })],
    paths: [{ id: 'a', name: '시험선', color, nodeIds: ['start', 'end'] }],
    edges: [{ routeId: 'a', color, sourceId: 'start', targetId: 'end', points: [{ x: 100, y: 300 }, { x: 400, y: 300 }, { x: 400, y: 500 }], lineWidth: 5, kind: 'simple' }],
    excludedStations: 0, excludedRoutes: 0, radius: 8, normalRadius: 5, fontSize: 19, badgeSize: 15,
    legend: { x: 36, y: 590, width: 1128, height: 24 },
  }
}
function render(input: NetworkSchematicLayout) {
  const measurement = { measureText: (text: string) => ({ width: [...text].length * 10 }) } as CanvasRenderingContext2D
  const scene = new SvgScene({ width: 1200, height: 675 }, measurement)
  drawNetworkSchematicCard(scene.context, cardLayout(1200, 675), { routeName: '시험선', color, stationCount: 2, lengthMetres: 1000 }, 'light', input, [])
  return scene.serialize([])
}
const coloredPaths = (svg: string) => (svg.match(/<path\b[^>]*>/g) ?? []).filter(path => path.includes('stroke="' + color + '"'))

describe('safe schematic corner rendering', () => {
  it('rounds an open bend in the shared SVG scene while retaining station centers and input', () => {
    const input = diagram(), before = JSON.stringify(input), svg = render(input)
    expect(coloredPaths(svg).some(path => /d="[^"]*Q/.test(path))).toBe(true)
    expect(svg).toContain('cx="100" cy="300"')
    expect(svg).toContain('cx="400" cy="500"')
    expect(svg).toContain('railsketch.pages.dev')
    expect(JSON.stringify(input)).toBe(before)
  })
  it('keeps a hard bend when its rounded interior could touch an independently placed label', () => {
    const input = diagram()
    input.nodes.push(stop('independent', 800, 400, { x: 389, y: 310, width: 2, height: 2 }))
    expect(coloredPaths(render(input)).some(path => /d="[^"]*Q/.test(path))).toBe(false)
  })
  it('does not move a bend into a neighboring colored lane', () => {
    const input = diagram()
    input.paths.push({ id: 'b', name: '병행선', color: '#004a85', nodeIds: ['other-a', 'other-b'] })
    input.nodes.push(stop('other-a', 150, 309, farLabel), stop('other-b', 500, 309, { ...farLabel, y: 470 }))
    input.edges.push({ routeId: 'b', color: '#004a85', sourceId: 'other-a', targetId: 'other-b', points: [{ x: 150, y: 309 }, { x: 500, y: 309 }], lineWidth: 5, kind: 'direct' })
    expect(coloredPaths(render(input)).some(path => /d="[^"]*Q/.test(path))).toBe(false)
  })
  it('preserves the straight station approach when a bend is too close to its source', () => {
    const input = diagram()
    input.edges[0].points[1].x = 110
    input.edges[0].points[2].x = 110
    input.nodes[1].x = 110
    expect(coloredPaths(render(input)).some(path => /d="[^"]*Q/.test(path))).toBe(false)
  })
})

