// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it } from 'vitest'
import LayerPanel from './LayerPanel'
import type { Baseline } from '../lib/baseline'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
it('searches and counts only lines with registered stations and restores the compact list after clearing', async () => {
  const lines: Baseline['lines'] = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: i < 9 ? `등록 노선 ${i}` : `빈 노선 ${i}`, mode: 'urban', status: 'operating', geometry: null, geometryQuality: 'unknown', sourceName: '시험', sourceUrl: 'https://example.org/', sourceDate: null, verifiedAt: '2026-10-05', note: '' }))
  const baseline: Baseline = { lines, stations: lines.slice(0, 9).map(l => ({ id: l.id, name: '역', lineIds: [l.id, l.id], coordinate: null, sourceName: '시험', sourceUrl: 'https://example.org/', sourceDate: null })), tracks: [], coverage: null, error: null }
  const container = document.createElement('div'); document.body.append(container); const root = createRoot(container)
  try {
    await act(async () => root.render(<LayerPanel baseline={baseline} visible={{ operating: true, construction: true, approved: true, basic_plan: true, network_plan: true, concept: true }} toggle={() => {}} selectedLineId={null} selectLine={() => {}} collapsed={false} onToggleCollapsed={() => {}}/>))
    expect(container.querySelectorAll('.line-row')).toHaveLength(9)
    expect(container.querySelector('.layer-toggle em')?.textContent).toBe('9')
    const input = container.querySelector<HTMLInputElement>('[aria-label="노선 검색"]')!
    const search = async (value: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
    await search('빈 노선'); expect(container.querySelectorAll('.line-row')).toHaveLength(0); expect(container.querySelector('[role="status"]')?.textContent).toBe('검색 결과가 없습니다.')
    await search('등록 노선 1'); expect(container.querySelectorAll('.line-row')).toHaveLength(1); expect(container.querySelector('.layer-toggle em')?.textContent).toBe('1/9')
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="검색어 지우기"]')!.click())
    expect(container.querySelectorAll('.line-row')).toHaveLength(9); expect(input.value).toBe('')
    expect(baseline.lines).toHaveLength(12)
  } finally { await act(async () => root.unmount()); container.remove() }
})
