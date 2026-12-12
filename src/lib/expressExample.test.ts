import { describe, expect, it } from 'vitest'
import { createExpressExample } from './expressExample'
import { analyzeOperations, analyzeSnapshot } from './operationsAnalysis'
import { parseScenario } from './scenario'

describe('급행 비교 합성 예제 (#73)', () => {
  it('starts a separate editable scenario with three saved questions and an explicit synthetic basis', () => {
    const example = createExpressExample('example-express-v1')
    expect(example.id).not.toBe(createExpressExample('example-express-v1').id)
    expect(example.name).toContain('합성 예제')
    expect(example.routes[0].stations).toHaveLength(6)
    const study = example.operationalStudy!
    expect(study.journeys).toHaveLength(3)
    expect(study.conditions.evidence.sourceName).toContain('합성 예제')
    expect(study.conditions.evidence.note).toContain('실제 운행')
    expect(study.profiles).toHaveLength(2)
    expect(study.profiles.every(profile => profile.evidence.sourceName.includes('합성 예제'))).toBe(true)
    expect(study.snapshots[0].dataVersion).toBe(example.dataVersion)
    expect(parseScenario(JSON.parse(JSON.stringify(example)))).toEqual(example)
  })

  it('shows a long-distance gain, a skipped-station loss, and the reverse journey using the real analyzer', () => {
    const example = createExpressExample('example-express-v1'), study = example.operationalStudy!
    const deltas = study.journeys!.map(journey => {
      const base = analyzeSnapshot(study.snapshots[0], study.conditions, journey.origin, journey.destination)
      const current = analyzeOperations(example.routes, study, journey.origin, journey.destination)
      expect(base.issues).toEqual([])
      expect(current.issues).toEqual([])
      return current.journey!.totalMinutes - base.journey!.totalMinutes
    })
    expect(deltas[0]).toBeLessThan(0)
    expect(deltas[1]).toBeGreaterThan(0)
    expect(deltas[2]).toBe(deltas[0])
  })

  it('returns independent routes, profiles, and frozen baseline data on every call', () => {
    const first = createExpressExample('test'), second = createExpressExample('test')
    first.routes[0].stations[0].name = 'changed'
    first.operationalStudy!.profiles[0].headwaySeconds = 999
    expect(second.routes[0].stations[0].name).not.toBe('changed')
    expect(first.operationalStudy!.snapshots[0].profiles[0].headwaySeconds).toBe(360)
    expect(second.operationalStudy!.profiles[0].headwaySeconds).toBe(720)
  })
})
