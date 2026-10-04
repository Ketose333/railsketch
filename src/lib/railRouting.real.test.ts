import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { appendJourney, minimumTransferJourney, parseRoutingNetwork } from './railRouting'
import { blankScenario, parseScenario } from './scenario'
import type { Baseline } from './baseline'

const read = (file: string) => JSON.parse(readFileSync(new URL(`../../public/data/${file}`, import.meta.url), 'utf8'))
const baseline: Baseline = { coverage: read('coverage.json'), lines: read('rail-lines.json'), stations: read('stations.json'), tracks: read('track-segments.json'), error: null }
const network = parseRoutingNetwork(read('routing-network.json'), baseline)
it('generates actual validated Jonggak to Jongno5ga with zero transfers', async () => {
  const journey = await minimumTransferJourney(network, 'seoul-metro-1-152', 'seoul-metro-1-154', new AbortController().signal)
  expect(journey.transferCount).toBe(0)
  const generated = appendJourney(blankScenario(network.dataVersion), journey, network, baseline)
  expect(parseScenario(generated)).toEqual(generated)
  expect(generated.routes[1].stations.map(s => s.name)).toEqual(['종각', '종로3가', '종로5가'])
})
it('uses the official Dongdaemun interchange and keeps walking out of ride geometry', async () => {
  const journey = await minimumTransferJourney(network, 'seoul-metro-1-153', 'seoul-metro-4-420', new AbortController().signal)
  expect(journey.transferCount).toBe(1)
  expect(journey.legs.some(l => l.kind === 'transfer' && l.transferId === 'reviewed-dongdaemun-1-4')).toBe(true)
  const generated = appendJourney(blankScenario(network.dataVersion), journey, network, baseline)
  expect(generated.routes).toHaveLength(3)
  expect(parseScenario(generated)).toEqual(generated)
  expect(generated.routes[1].geometry.coordinates.at(-1)).not.toEqual(generated.routes[2].geometry.coordinates[0])
})
