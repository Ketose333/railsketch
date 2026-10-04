// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appendAnchor, applyRoadPath } from './alignment'
import { pushHistory, undoHistory, type History } from './history'
import { RoadRouteError, type RoadPhase } from './roads'
import { blankScenario } from './scenario'
import { ROAD_APPLIED_MESSAGE, ROAD_CANCEL_MESSAGE, ROAD_STALE_MESSAGE, useRoadFollow, type RoadStatus } from './useRoadFollow'
import type { Coordinate, Scenario, ScenarioRoute } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const a: Coordinate = [127, 37], b: Coordinate = [127.02, 37], c: Coordinate = [127.04, 37]
let base: ScenarioRoute = { id: 'r', name: '가상', color: '#abcdef', geometry: { type: 'LineString', coordinates: [] }, stations: [] }
for (const point of [a, b, c]) base = appendAnchor(base, point)
const start: Scenario = { ...blankScenario('fixture'), routes: [base] }
const road = (from: Coordinate, to: Coordinate): Coordinate[] => [from, [(from[0] + to[0]) / 2, 37.003], to]

type Call = { a: Coordinate; b: Coordinate; signal: AbortSignal; onPhase: (phase: RoadPhase) => void; resolve: (path: Coordinate[]) => void; reject: (error: unknown) => void }
let calls: Call[]
let messages: string[]
let api: { history: History; status: RoadStatus; start: () => Promise<void>; cancel: (message?: string) => void; edit: () => void; undo: () => void; select: (segment: number | null) => void; toggleTheme: () => void }

function Harness() {
  const [history, setHistory] = useState<History>({ past: [], current: start, future: [] })
  const [segment, setSegment] = useState<number | null>(0)
  const [theme, setTheme] = useState('dark')
  const historyRef = useRef(history)
  historyRef.current = history
  const roadFollow = useRoadFollow({
    scenario: history.current, segment, theme,
    find: (from, to, signal, onPhase) => new Promise((resolve, reject) => { calls.push({ a: from, b: to, signal, onPhase, resolve, reject }) }),
    apply: (index, path, scenarioAtStart) => {
      if (historyRef.current.current !== scenarioAtStart) return false
      const current = historyRef.current.current
      const next = { ...current, routes: [applyRoadPath(current.routes[0], index, path)] }
      historyRef.current = pushHistory(historyRef.current, next)
      setHistory(historyRef.current)
      return true
    },
    onMessage: message => messages.push(message),
  })
  api = {
    history, status: roadFollow.status, start: roadFollow.start, cancel: roadFollow.cancel,
    edit: () => setHistory(prev => pushHistory(prev, { ...prev.current, name: `${prev.current.name}!` })),
    undo: () => setHistory(undoHistory),
    select: setSegment,
    toggleTheme: () => setTheme(value => value === 'dark' ? 'light' : 'dark'),
  }
  return null
}

let root: Root
beforeEach(() => {
  calls = []
  messages = []
  root = createRoot(document.createElement('div'))
  act(() => root.render(<Harness/>))
})
afterEach(() => { act(() => root.unmount()) })

const begin = async () => { await act(async () => { void api.start() }) }
const finish = async (call: Call, path: Coordinate[]) => { await act(async () => { call.resolve(path); await Promise.resolve() }) }

describe('useRoadFollow async stale protection (#59)', () => {
  it('applies a current result as exactly one undo step and reports progress phases', async () => {
    await begin()
    expect(calls).toHaveLength(1)
    expect([calls[0].a, calls[0].b]).toEqual([a, b])
    expect(api.status).toEqual({ segment: 0, phase: 'index' })
    act(() => calls[0].onPhase('search'))
    expect(api.status).toEqual({ segment: 0, phase: 'search' })
    await finish(calls[0], road(a, b))
    expect(api.status).toBeNull()
    expect(api.history.past).toHaveLength(1)
    expect(api.history.current.routes[0].alignment!.paths).toEqual([road(a, b), null])
    expect(api.history.current.routes[0].color).toBe('#abcdef')
    expect(messages).toEqual([ROAD_APPLIED_MESSAGE])
    act(() => api.undo())
    expect(api.history.current).toBe(start)
  })

  it.each([
    ['an edit', () => api.edit()],
    ['another selection', () => api.select(1)],
    ['a theme change', () => api.toggleTheme()],
  ])('cancels and ignores the late result after %s', async (_label, change) => {
    await begin()
    const call = calls[0]
    act(() => change())
    expect(call.signal.aborted).toBe(true)
    expect(api.status).toBeNull()
    expect(messages).toEqual([ROAD_STALE_MESSAGE])
    const before = api.history
    await finish(call, road(a, b))
    expect(api.history).toBe(before)
    expect(api.history.current.routes[0].alignment!.paths).toBeUndefined()
  })

  it('lets a new request replace the old one so only the newest result can apply', async () => {
    await begin()
    act(() => api.select(1))
    messages = []
    await begin()
    expect(calls).toHaveLength(2)
    expect([calls[1].a, calls[1].b]).toEqual([b, c])
    await begin()
    expect(calls[1].signal.aborted).toBe(true)
    await finish(calls[1], road(b, c))
    expect(api.history.past).toHaveLength(0)
    await finish(calls[2], road(b, c))
    expect(api.history.current.routes[0].alignment!.paths).toEqual([null, road(b, c)])
  })

  it('cancels on request and on unmount, keeping the original', async () => {
    await begin()
    act(() => api.cancel(ROAD_CANCEL_MESSAGE))
    expect(calls[0].signal.aborted).toBe(true)
    expect(messages).toEqual([ROAD_CANCEL_MESSAGE])
    await finish(calls[0], road(a, b))
    expect(api.history.past).toHaveLength(0)
    await begin()
    act(() => root.unmount())
    expect(calls[1].signal.aborted).toBe(true)
    root = createRoot(document.createElement('div'))
  })

  it('shows the failure reason and keeps the original scenario', async () => {
    await begin()
    await act(async () => { calls[0].reject(new RoadRouteError('앵커 100m 안에 주요 도로가 없습니다.')); await Promise.resolve() })
    expect(messages).toEqual(['앵커 100m 안에 주요 도로가 없습니다.'])
    // 실패한 요청의 남은 하위 작업도 중단한다.
    expect(calls[0].signal.aborted).toBe(true)
    expect(api.status).toBeNull()
    expect(api.history.current).toBe(start)
  })

  it('cancels when undo restores an earlier scenario', async () => {
    act(() => api.edit())
    await begin()
    act(() => api.undo())
    expect(calls[0].signal.aborted).toBe(true)
    await finish(calls[0], road(a, b))
    expect(api.history.current).toBe(start)
    expect(api.history.future).toHaveLength(1)
  })
})
