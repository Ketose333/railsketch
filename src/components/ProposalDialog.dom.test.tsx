// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProposalDialog from './ProposalDialog'
import { blankScenario } from '../lib/scenario'
import { readPlanningFile } from '../lib/proposalPlanning'
import type { Baseline } from '../lib/baseline'
import type { Scenario } from '../types'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
vi.mock('../lib/proposalPlanning', async original => ({ ...await original<typeof import('../lib/proposalPlanning')>(), readPlanningFile: vi.fn() }))
const baseline: Baseline = { coverage: null, stations: [], tracks: [], error: null, lines: [{ id: 'real', name: '계획 노선', mode: 'urban', status: 'network_plan', geometry: null, geometryQuality: 'unknown', sourceName: '계획 기관', sourceUrl: 'https://example.com/plan', sourceDate: null, verifiedAt: '2026-10-05', note: '정확 좌표 미확보' }] }
const geometry = { type: 'LineString', coordinates: [[127, 37.5], [127.02, 37.5]] }
let container: HTMLDivElement, root: Root, scenario: Scenario
const apply = vi.fn<(next: Scenario, base: Scenario) => boolean>(() => true)
const close = vi.fn()
const render = async (current = scenario) => { await act(async () => root.render(<ProposalDialog baseline={baseline} scenario={current} apply={apply} onClose={close}/>)) }
const selectLine = async (value: string) => { await act(async () => { const select = container.querySelector<HTMLSelectElement>('[aria-label="기준 계획 노선"]')!; select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })) }) }
const input = async (label: string, value: string) => { await act(async () => { const node = container.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })) }) }
const upload = async () => { await act(async () => { const node = container.querySelector<HTMLInputElement>('[aria-label="제안 선형 GeoJSON"]')!; Object.defineProperty(node, 'files', { value: [new File(['{}'], 'proposal.geojson')], configurable: true }); node.dispatchEvent(new Event('change', { bubbles: true })) }) }
const clickApply = async () => { await act(async () => [...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === '제안 선형으로 설계안 추가')!.click()) }
beforeEach(async () => { vi.clearAllMocks(); apply.mockReturnValue(true); scenario = blankScenario('2026-10-05'); container = document.createElement('div'); document.body.append(container); root = createRoot(container); await render() })
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

it('keeps keyboard focus inside, closes on Escape, and restores the opener', async () => {
  await act(async () => root.render(null))
  const opener = document.createElement('button'); document.body.append(opener); opener.focus()
  try {
    await render()
    const first = container.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
    const last = container.querySelector<HTMLInputElement>('[aria-label="역세권 반경 가정"]')!
    await act(async () => { last.focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })) })
    expect(document.activeElement).toBe(first)
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })) })
    expect(close).toHaveBeenCalledOnce()
    await act(async () => root.render(null))
    expect(document.activeElement).toBe(opener)
  } finally { opener.remove() }
})

it('has proposal inputs and no existing-rail journey search; never fabricates a line from the catalog', async () => {
  expect(container.textContent).not.toContain('최소 환승 경로 찾기')
  expect(container.querySelector('[aria-label="출발역"]')).toBeNull()
  await selectLine('real')
  expect(container.textContent).toContain('정확한 선형 좌표가 없습니다')
  expect([...container.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === '제안 선형으로 설계안 추가')!.disabled).toBe(true)
})
it('validates geometry and source provenance before appending the untouched proposed alignment', async () => {
  vi.mocked(readPlanningFile).mockResolvedValue({ value: geometry, sha256: 'a'.repeat(64) })
  await selectLine('real'); await upload(); await clickApply()
  expect(apply).not.toHaveBeenCalled(); expect(container.querySelector('[role="alert"]')).not.toBeNull()
  await input('선형 원천 기관', '시험 원천'); await input('선형 원천 URL', 'https://example.com/alignment'); await input('자료 이용 조건', '시험 원천 사용 허가')
  await clickApply()
  const [next, base] = apply.mock.calls[0]
  expect(base).toBe(scenario); expect(next.routes).toHaveLength(2)
  expect(next.routes[1].geometry).toEqual(geometry)
  expect(next.routes[1].proposalReference?.alignmentSource.fileSha256).toBe('a'.repeat(64))
  expect(close).toHaveBeenCalledOnce()
})
it('rejects a late file read after the selected proposal changes', async () => {
  let resolve!: (value: { value: unknown; sha256: string }) => void
  vi.mocked(readPlanningFile).mockImplementation(() => new Promise(done => { resolve = done }))
  await selectLine('real'); await upload(); await selectLine('')
  await act(async () => resolve({ value: geometry, sha256: 'a'.repeat(64) }))
  await clickApply(); expect(apply).not.toHaveBeenCalled()
  expect(container.textContent).not.toContain('2개 좌표 확인')
})
it('discards a read for an obsolete scenario and preserves the current design', async () => {
  let resolve!: (value: { value: unknown; sha256: string }) => void
  vi.mocked(readPlanningFile).mockImplementation(() => new Promise(done => { resolve = done }))
  await selectLine('real'); await upload(); await render(blankScenario('2026-10-05'))
  await act(async () => resolve({ value: geometry, sha256: 'a'.repeat(64) }))
  expect(container.textContent).not.toContain('2개 좌표 확인')
  expect(apply).not.toHaveBeenCalled()
})
