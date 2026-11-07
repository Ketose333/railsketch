// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import InspectorPanel, { type SectionControls } from './InspectorPanel'
import { blankScenario } from '../lib/scenario'
import { sectionView } from '../lib/routeSections'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const scenario = () => {
  const s = blankScenario('분기 검사')
  s.routes[0].geometry.coordinates = [[127, 37], [127.02, 37]]
  s.routes[0].stations = [{ id: 'a', name: '구로', coordinate: [127.01, 37], along: { segment: 0, t: 0.5 } }, { id: 'z', name: '선 밖', coordinate: [127.01, 37.1] }]
  s.routes[0].branches = [{ id: 'long', name: '경인선', fromStationId: 'a', geometry: { type: 'LineString', coordinates: [[127.01, 37], [127.01, 37.01]] }, stations: [{ id: 'b', name: '구일', coordinate: [127.01, 37.01], along: { segment: 0, t: 1 } }] }]
  return s
}

function render(props: Partial<ComponentProps<typeof InspectorPanel>> & { sections: SectionControls }) {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  const base: ComponentProps<typeof InspectorPanel> = {
    scenario: scenario(), baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, mode: 'select', selected: null, selectedExistingStationId: null,
    warnings: [], canRetryTiles: false, canAddRoute: true, onAddRoute: vi.fn(), onDeleteRoute: vi.fn(), onSelectRoute: vi.fn(), onRetryTiles: vi.fn(), onSelectStation: vi.fn(), onSelectExistingStation: vi.fn(), onChangeScenarioName: vi.fn(), onChangeRouteName: vi.fn(), onChangeStationName: vi.fn(), onRemove: vi.fn(), onDisconnect: vi.fn(), onWarningClick: vi.fn(), collapsed: false, onToggleCollapsed: vi.fn(),
  }
  act(() => root.render(<InspectorPanel {...base} {...props}/>))
  return { container, cleanup: () => { act(() => root.unmount()); container.remove() } }
}
const controls = (overrides: Partial<SectionControls> = {}): SectionControls => ({ branches: [{ id: 'long', label: '경인선', name: '경인선' }], activeBranchId: null, pending: false, canAdd: true, onSelect: vi.fn(), onStart: vi.fn(), onRename: vi.fn(), onDelete: vi.fn(), ...overrides })

it('shows trunk and branch tabs, and offers a branch start only on on-line stations (#99 stage 2)', () => {
  const sections = controls()
  const { container, cleanup } = render({ sections, selected: { kind: 'station', index: 0 } })
  try {
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('.section-tabs button')]
    expect(tabs.map(tab => [tab.textContent, tab.getAttribute('aria-pressed')])).toEqual([['본선', 'true'], ['경인선', 'false']])
    expect(tabs[1].getAttribute('aria-label')).toBe('분기: 경인선')
    act(() => tabs[1].click())
    expect(sections.onSelect).toHaveBeenCalledWith('long')
    const start = [...container.querySelectorAll('button')].find(button => button.textContent === '여기서 분기 추가')!
    act(() => start.click())
    expect(sections.onStart).toHaveBeenCalledOnce()
    // 한도는 본선과 분기의 합계다(역 2 + 1).
    expect(container.querySelector('.limit-meter')?.textContent).toContain('역 3/500')
  } finally { cleanup() }
  const offLine = render({ sections: controls(), selected: { kind: 'station', index: 1 } })
  try { expect([...offLine.container.querySelectorAll('button')].some(button => button.textContent === '여기서 분기 추가')).toBe(false) } finally { offLine.cleanup() }
})

it('edits the active branch name, asks to delete it, and hides trunk-only reviews (#99 stage 2)', () => {
  const sections = controls({ activeBranchId: 'long' })
  const { container, cleanup } = render({ sections, scenario: sectionView(scenario(), 'long'), selected: { kind: 'station', index: 0 } })
  try {
    expect(container.querySelector('.section-tabs button[aria-pressed="true"]')?.textContent).toBe('경인선')
    expect(container.querySelector('.station-list')?.textContent).toContain('구일')
    expect(container.textContent).toContain('수요·공사비 검토는 본선 기준입니다')
    expect(container.textContent).toContain('다른 가상 노선과 환승 연결할 수 없습니다')
    expect(container.querySelector('.limit-meter')?.textContent).toContain('역 3/500')
    const input = [...container.querySelectorAll('label')].find(label => label.textContent?.startsWith('분기 이름'))!.querySelector('input')!
    expect(input.value).toBe('경인선')
    const remove = [...container.querySelectorAll('button')].find(button => button.textContent === '분기 삭제')!
    act(() => remove.click())
    expect(sections.onDelete).toHaveBeenCalledOnce()
  } finally { cleanup() }
})

it('disables the branch start while another branch is pending or the limit is reached (#99 stage 2)', () => {
  for (const sections of [controls({ pending: true }), controls({ canAdd: false })]) {
    const { container, cleanup } = render({ sections, selected: { kind: 'station', index: 0 } })
    try { expect([...container.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === '여기서 분기 추가')!.disabled).toBe(true) } finally { cleanup() }
  }
})

it('renames a branch once when editing ends, not on every keystroke (#111 review P2)', () => {
  const sections = controls({ activeBranchId: 'long' })
  const { container, cleanup } = render({ sections, scenario: sectionView(scenario(), 'long') })
  try {
    const input = [...container.querySelectorAll('label')].find(label => label.textContent?.startsWith('분기 이름'))!.querySelector('input')!
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    for (const value of ['경', '경인', '경인 지선']) act(() => { setValue.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
    expect(sections.onRename).not.toHaveBeenCalled()
    act(() => { input.focus(); input.blur() })
    expect(sections.onRename).toHaveBeenCalledExactlyOnceWith('경인 지선')
  } finally { cleanup() }
})
