// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import CostReview from './CostReview'
import type { ScenarioRoute } from '../types'
import type { RouteCostStudy } from '../lib/proposalCosts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let container: HTMLDivElement, root: Root, route: ScenarioRoute
const apply = vi.fn<(study: RouteCostStudy) => void>()
const render = async () => { await act(async () => root.render(<CostReview route={route} selectedSegment={0} onApply={apply}/>)) }
const click = async (text: string) => { await act(async () => [...container.querySelectorAll('button')].find(b => b.textContent === text)!.click()) }
const input = async (text: string, value: string) => { await act(async () => { const node = [...container.querySelectorAll('label')].find(l => l.textContent?.startsWith(text))!.querySelector('input')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })) }) }
beforeEach(async () => {
  vi.clearAllMocks(); container = document.createElement('div'); document.body.append(container); root = createRoot(container)
  route = { id: 'r', name: '시험', geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] }, stations: [], proposalReference: { schemaVersion: 1, lineId: 'p', name: '시험', planSource: { name: '시험', url: 'https://example.com/', date: null, verifiedAt: '2026-10-05' }, alignmentSource: { name: '시험', url: 'https://example.com/', date: null, quality: 'schematic', crs: 'EPSG:4326', accuracyMetres: null, fileSha256: 'a'.repeat(64), usageTerms: '합성 시험' }, geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] } } }
  await render()
})
afterEach(async () => { await act(async () => root.unmount()); container.remove() })

it('exposes the existing cost assumptions for a freehand route without a proposal reference', async () => {
  delete route.proposalReference
  await render()
  expect(container.querySelector('[aria-label="공사비 비교"]')).not.toBeNull()
  expect(container.querySelector('summary')?.textContent).toContain('공사비 범위 비교')
  await click('전 구간 신설'); await input('자료 기준연도', '2026'); await input('단가 출처', '자유 노선 검토 가정'); await input('신설 하한', '100'); await input('신설 상한', '200')
  await click('공사비 가정 적용')
  expect(apply.mock.calls[0][0]).toMatchObject({ sourceName: '자유 노선 검토 가정', newUnitCost: { low: 100, high: 200 } })
})

it('does not invent unit prices and requires explicit provenance before applying', async () => {
  expect([...container.querySelectorAll('input')].every(i => i.value === '')).toBe(true)
  await click('공사비 가정 적용'); expect(apply).not.toHaveBeenCalled(); expect(container.querySelector('[role="alert"]')).not.toBeNull()
  await click('전 구간 신설'); await input('자료 기준연도', '2026'); await input('단가 출처', '시험 가정'); await input('신설 하한', '100'); await input('신설 상한', '200')
  await click('공사비 가정 적용')
  expect(apply).toHaveBeenCalledTimes(1); expect(apply.mock.calls[0][0]).toMatchObject({ sectionKinds: ['new'], sourceName: '시험 가정', newUnitCost: { low: 100, high: 200 }, reuseUnitCost: null })
  route = { ...route, costStudy: apply.mock.calls[0][0] }; await render()
  expect(container.textContent).toContain('2026년 기준')
  route = { ...route, geometry: { type: 'LineString', coordinates: [[127, 37], [127.02, 37]] } }; await render()
  expect(container.textContent).toContain('선형이 변경되어')
  expect(container.textContent).not.toContain('2026년 기준')
})

it('requires classification refresh after adding a segment while preserving typed source', async () => {
  await input('단가 출처', '입력 중'); await click('전 구간 신설')
  route = { ...route, geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37], [127.02, 37]] } }; await render()
  await click('공사비 가정 적용'); expect(apply).not.toHaveBeenCalled()
  expect(container.querySelector('[role="alert"]')?.textContent).toContain('구간 수가 바뀌었습니다')
  expect([...container.querySelectorAll('input')].some(i => i.value === '입력 중')).toBe(true)
})
