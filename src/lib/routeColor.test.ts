import { afterEach, describe, expect, it, vi } from 'vitest'
import { VIRTUAL_LINE_COLOR } from '../config'
import { mergeHistory, pushHistory, recolorRoute, redoHistory, undoHistory, type History } from './history'
import { isRouteColor, parseScenario, routeColor } from './scenario'
import { saveScenario } from './storage'
import type { Scenario } from '../types'

const make = (color?: unknown) => ({ schemaVersion: 1, id: 's1', name: '시험', updatedAt: '2026-10-02T00:00:00.000Z', dataVersion: '2026-09-29', routes: [{ id: 'r1', name: '가상 1호선', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37.01]] }, stations: [{ id: 'a', name: 'A', coordinate: [127, 37] }], ...(color !== undefined && { color }) }] })
const withColor = (scenario: Scenario, color: string): Scenario => ({ ...scenario, routes: [{ ...scenario.routes[0], color }] })

describe('route color parsing (#59)', () => {
  it('keeps legacy files without a color field and renders them with the default blue', () => {
    const parsed = parseScenario(make())
    expect('color' in parsed.routes[0]).toBe(false)
    expect(JSON.stringify(parsed)).not.toContain('color')
    expect(routeColor(parsed.routes[0])).toBe('#0054A6')
    expect(routeColor(undefined)).toBe(VIRTUAL_LINE_COLOR)
  })

  it('accepts six-digit hex colors in either case and preserves them', () => {
    for (const color of ['#1a2b3c', '#A1B2C3', '#000000', '#FFFFFF']) {
      const parsed = parseScenario(make(color))
      expect(parsed.routes[0].color).toBe(color)
      expect(routeColor(parsed.routes[0])).toBe(color)
    }
  })

  it('rejects anything that is not #RRGGBB with a user-facing message', () => {
    for (const color of ['#fff', 'red', '#12345G', '#1234567', '#FF4FD8AA', '1a2b3c', ' #1a2b3c', '', null, 123, ['#1a2b3c'], { r: 1 }]) {
      expect(() => parseScenario(make(color))).toThrow('노선 색상은 #RRGGBB 형식이어야 합니다.')
      expect(isRouteColor(color)).toBe(false)
    }
  })

  it('round-trips through JSON export/import', () => {
    const parsed = parseScenario(make('#12ab9f'))
    const reimported = parseScenario(JSON.parse(JSON.stringify(parsed, null, 2)))
    expect(reimported).toEqual(parsed)
    expect(reimported.routes[0].color).toBe('#12ab9f')
  })
})

describe('route color persistence (#59)', () => {
  afterEach(() => vi.unstubAllGlobals())

  function fakeIndexedDb() {
    const puts: unknown[] = []
    const tx: Record<string, any> = {}
    tx.objectStore = () => ({ put: (value: unknown) => { puts.push(value); const request: Record<string, any> = {}; queueMicrotask(() => { request.onsuccess?.(); tx.oncomplete?.() }); return request } })
    const db = { close: vi.fn(), transaction: () => tx, objectStoreNames: { contains: () => true } }
    const open = vi.fn(() => { const request: Record<string, any> = { result: db }; queueMicrotask(() => request.onsuccess?.()); return request })
    vi.stubGlobal('indexedDB', { open })
    return { puts, open }
  }

  it('saves the chosen color and keeps legacy routes without one', async () => {
    const { puts } = fakeIndexedDb()
    await saveScenario(parseScenario(make('#336699')))
    await saveScenario(parseScenario(make()))
    expect((puts[0] as Scenario).routes[0].color).toBe('#336699')
    expect('color' in (puts[1] as Scenario).routes[0]).toBe(false)
  })

  it('refuses to save an invalid color before touching browser storage', async () => {
    const { open, puts } = fakeIndexedDb()
    const broken = withColor(parseScenario(make()), 'pink')
    await expect(saveScenario(broken)).rejects.toThrow('노선 색상은 #RRGGBB 형식이어야 합니다.')
    expect(open).not.toHaveBeenCalled()
    expect(puts).toHaveLength(0)
  })
})

describe('route color undo/redo (#59)', () => {
  const base = parseScenario(make())

  it('merges continuous color input into one undo step', () => {
    let history: History = { past: [], current: base, future: [] }
    let session: Scenario | null = null
    for (const color of ['#110000', '#220000', '#330000']) {
      const next = withColor(history.current, color)
      history = mergeHistory(history, next, session)
      session = next
    }
    expect(history.past).toHaveLength(1)
    expect(history.current.routes[0].color).toBe('#330000')
    const undone = undoHistory(history)
    expect(undone.current).toBe(base)
    expect('color' in undone.current.routes[0]).toBe(false)
    const redone = redoHistory(undone)
    expect(redone.current.routes[0].color).toBe('#330000')
  })

  it('starts a new step once another edit, undo or a new pick intervenes', () => {
    const first = withColor(base, '#111111')
    let history = mergeHistory({ past: [], current: base, future: [] }, first, null)
    // 다른 편집이 끼면 직전 색상 결과가 더 이상 현재가 아니므로 병합하지 않는다.
    const renamed = { ...history.current, name: '이름 변경' }
    history = pushHistory(history, renamed)
    history = mergeHistory(history, withColor(renamed, '#222222'), first)
    expect(history.past).toHaveLength(3)
    // 선택이 끝난 뒤(session=null)의 새 선택도 별도 단계다.
    history = mergeHistory(history, withColor(history.current, '#333333'), null)
    expect(history.past).toHaveLength(4)
    // undo 뒤에는 이전 세션 결과와 달라 새 단계가 되고 redo 는 비워진다.
    const session = history.current
    const undone = undoHistory(history)
    const after = mergeHistory(undone, withColor(undone.current, '#444444'), session)
    expect(after.past).toHaveLength(4)
    expect(after.future).toHaveLength(0)
    expect(undoHistory(after).current.routes[0].color).toBe('#222222')
  })

  it('keeps the color through unrelated undo/redo steps', () => {
    const colored = withColor(base, '#abcdef')
    let history = pushHistory({ past: [], current: base, future: [] }, colored)
    history = pushHistory(history, { ...colored, name: '다음 편집' })
    const undone = undoHistory(history)
    expect(undone.current.routes[0].color).toBe('#abcdef')
    expect(redoHistory(undone).current.routes[0].color).toBe('#abcdef')
  })
})

describe('recolorRoute (#59)', () => {
  const base = parseScenario(make())
  const start: History = { past: [], current: base, future: [] }

  it('records one undo step per pick session and only touches the route color', () => {
    let history = start
    let session: Scenario | null = null
    for (const color of ['#101010', '#202020', '#303030']) {
      history = recolorRoute(history, color, session, new Date('2026-10-02T01:00:00.000Z'))!
      session = history.current
    }
    expect(history.past).toEqual([base])
    expect(history.current.routes[0]).toEqual({ ...base.routes[0], color: '#303030' })
    expect(history.current.updatedAt).toBe('2026-10-02T01:00:00.000Z')
    expect(base.routes[0].color).toBeUndefined()
    // 선택 종료(session=null) 후 다음 선택은 새 단계.
    const second = recolorRoute(history, '#404040', null)!
    expect(second.past).toHaveLength(2)
    expect(undoHistory(second).current.routes[0].color).toBe('#303030')
  })

  it('ignores picks that do not change the color (case-insensitive, default included)', () => {
    expect(recolorRoute(start, VIRTUAL_LINE_COLOR.toLowerCase(), null)).toBeNull()
    const colored = recolorRoute(start, '#ABCDEF', null)!
    expect(recolorRoute(colored, '#abcdef', colored.current)).toBeNull()
  })

  it('rejects invalid colors without changing history', () => {
    expect(() => recolorRoute(start, 'pink', null)).toThrow('노선 색상은 #RRGGBB 형식이어야 합니다.')
    expect(start.current).toBe(base)
  })

  it('produces scenarios that survive save validation and JSON round trip', () => {
    const colored = recolorRoute(start, '#0a0b0c', null)!.current
    expect(parseScenario(JSON.parse(JSON.stringify(colored)))).toEqual(colored)
  })
})
