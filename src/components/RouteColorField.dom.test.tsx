// @vitest-environment jsdom
import { act, useRef, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RouteColorField } from './InspectorPanel'
import { redoHistory, undoHistory, type History } from '../lib/history'
import { parseScenario, routeColor } from '../lib/scenario'
import { useRouteColorSession } from '../lib/useRouteColorSession'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const base = parseScenario({ schemaVersion: 1, id: 's1', name: '시험', updatedAt: '2026-10-02T00:00:00.000Z', dataVersion: '2026-09-29', routes: [{ id: 'r1', name: '가상 1호선', geometry: { type: 'LineString', coordinates: [] }, stations: [] }] })

let latest: History
let messages: string[]
/** App 과 같은 연결: history ref + useRouteColorSession + RouteColorField, undo/redo 때 세션 초기화. */
function Harness() {
  const [history, setHistory] = useState<History>({ past: [], current: base, future: [] })
  const historyRef = useRef(history)
  historyRef.current = history
  latest = history
  const session = useRouteColorSession(historyRef, setHistory, message => messages.push(message))
  return <>
    <RouteColorField color={routeColor(history.current.routes[0])} onChange={session.change} onCommit={session.reset}/>
    <button data-action="undo" onClick={() => { session.reset(); setHistory(undoHistory) }}>undo</button>
    <button data-action="redo" onClick={() => { session.reset(); setHistory(redoHistory) }}>redo</button>
  </>
}

let container: HTMLDivElement
let root: Root
beforeEach(() => {
  messages = []
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => root.render(<Harness/>))
})
afterEach(() => { act(() => root.unmount()); container.remove() })

const colorInput = () => container.querySelector<HTMLInputElement>('input[type="color"]')!
/** 브라우저 색상 선택기처럼 값을 바꾸고 input 이벤트를 보낸다(React onChange 는 input 이벤트를 듣는다). */
function input(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(colorInput(), value)
    colorInput().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const change = () => act(() => { colorInput().dispatchEvent(new Event('change', { bubbles: true })) })
const click = (action: string) => act(() => { container.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!.click() })

describe('route color picker wiring (#59)', () => {
  it('records input→input→change as exactly one undo step', () => {
    input('#110000')
    input('#220000')
    change()
    expect(latest.past).toHaveLength(1)
    expect(latest.past[0]).toBe(base)
    expect(latest.current.routes[0].color).toBe('#220000')
    expect(colorInput().value).toBe('#220000')
    // 다음 선택은 새 단계.
    input('#330000')
    change()
    expect(latest.past).toHaveLength(2)
    click('undo')
    expect(latest.current.routes[0].color).toBe('#220000')
    expect(messages).toEqual([])
  })

  it('does not merge into a session object that came back through undo→redo', () => {
    input('#110000')
    input('#220000')
    // 선택기를 닫기 전에 undo→redo 가 끼어도 다음 입력은 새 단계다.
    click('undo')
    click('redo')
    expect(latest.current.routes[0].color).toBe('#220000')
    input('#330000')
    change()
    expect(latest.past).toHaveLength(2)
    click('undo')
    expect(latest.current.routes[0].color).toBe('#220000')
  })
})
