// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import GenerateRouteDialog from './GenerateRouteDialog'
import { routingFixture } from '../lib/railRouting.fixture'
import { blankScenario } from '../lib/scenario'
import type { Scenario } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement, root: Root
const { baseline, network } = routingFixture()
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify(network))); c.close() } }) }))) })
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })
const button = (label: string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === label)!
const select = (label: string, value: string) => { const e = host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!; act(() => { e.value = value; e.dispatchEvent(new Event('change', { bubbles: true })) }) }
const render = (scenario = blankScenario(network.dataVersion), theme = 'light', apply = vi.fn<(next: Scenario, base: Scenario) => boolean>(() => true)) => { act(() => root.render(<GenerateRouteDialog baseline={baseline} scenario={scenario} theme={theme} apply={apply} onClose={() => {}}/>)); return apply }
it('loads routing only on request, previews transfers and adds separate ride routes', async () => {
  const apply = render(); expect(fetch).not.toHaveBeenCalled()
  select('출발역', 'a'); select('도착역', 'd')
  await act(async () => { button('최소 환승 경로 찾기').click() })
  expect(host.textContent).toContain('환승 1회'); expect(host.textContent).toContain('지원 역 4개 · 미지원 역 1개')
  act(() => button('가상노선에 추가').click())
  expect(apply.mock.calls[0][0].routes).toHaveLength(3)
  expect(apply.mock.calls[0][0].routes[1].generatedFrom?.legs).toHaveLength(3)
})
it('invalidates ready preview on endpoints, scenario and theme changes', async () => {
  const base = blankScenario(network.dataVersion); render(base)
  select('출발역', 'a'); select('도착역', 'c')
  await act(async () => { button('최소 환승 경로 찾기').click() })
  expect(button('가상노선에 추가')).toBeTruthy()
  render(base, 'dark'); expect(button('가상노선에 추가')).toBeUndefined()
  await act(async () => { button('최소 환승 경로 찾기').click() })
  render({ ...base, name: 'edited' }, 'dark'); expect(button('가상노선에 추가')).toBeUndefined()
})
it('keeps original route for unsupported or missing routing data', async () => {
  const apply = render(); select('출발역', 'a'); select('도착역', 'x')
  await act(async () => { button('최소 환승 경로 찾기').click() })
  expect(host.querySelector('[role="alert"]')!.textContent).toBe('운행 연결 자료가 부족합니다.')
  expect(apply).not.toHaveBeenCalled()
  vi.mocked(fetch).mockRejectedValueOnce(new Error('404'))
  select('도착역', 'c'); await act(async () => { button('최소 환승 경로 찾기').click() })
  expect(host.querySelector('[role="alert"]')!.textContent).toBe('운행 연결 자료가 부족합니다.')
})
it('discards a delayed response after scenario edit and explicit cancellation', async () => {
  const base = blankScenario(network.dataVersion), apply = render(base)
  let done!: (r: Response) => void
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { done = resolve }))
  select('출발역', 'a'); select('도착역', 'c')
  await act(async () => { button('최소 환승 경로 찾기').click() })
  render({ ...base, name: 'edited' })
  await act(async () => { done({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify(network))); c.close() } }) } as Response) })
  expect(button('가상노선에 추가')).toBeUndefined(); expect(apply).not.toHaveBeenCalled()
})
