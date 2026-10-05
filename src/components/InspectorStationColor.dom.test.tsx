// @vitest-environment jsdom
import { act, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import InspectorPanel from './InspectorPanel'
import { blankScenario } from '../lib/scenario'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

for (const theme of ['light', 'dark']) {
  it(`updates all three station number badges after route color changes and preserves station actions (${theme})`, () => {
    const container = document.createElement('div')
    container.dataset.theme = theme
    document.body.append(container)
    const root = createRoot(container)
    const scenario = blankScenario('배지 검사')
    scenario.routes[0].geometry.coordinates = [[127, 37], [128, 38]]
    scenario.routes[0].stations = [
      { id: 'a', name: '연결역', coordinate: [127, 37], along: { segment: 0, t: 0 }, connectsToStationId: 'existing' },
      { id: 'b', name: '선 밖 역', coordinate: [127, 38] },
      { id: 'c', name: '끝 역', coordinate: [128, 38], along: { segment: 0, t: 1 } },
    ]
    const props: ComponentProps<typeof InspectorPanel> = {
      scenario, baseline: { coverage: null, lines: [], stations: [], tracks: [], error: null }, mode: 'select', selected: { kind: 'station', index: 1 }, selectedExistingStationId: null,
      warnings: [], canRetryTiles: false, canAddRoute: true, onAddRoute: vi.fn(), onDeleteRoute: vi.fn(), onSelectRoute: vi.fn(), onRetryTiles: vi.fn(), onSelectStation: vi.fn(), onSelectExistingStation: vi.fn(), onChangeScenarioName: vi.fn(), onChangeRouteName: vi.fn(), onChangeRouteColor: vi.fn(), onChangeStationName: vi.fn(), onRemove: vi.fn(), onDisconnect: vi.fn(), onWarningClick: vi.fn(), collapsed: false, onToggleCollapsed: vi.fn(),
    }
    try {
      for (const [color, background, foreground] of [
        [undefined, 'rgb(0, 74, 133)', 'rgb(255, 255, 255)'],
        ['#12AB9F', 'rgb(18, 171, 159)', 'rgb(0, 0, 0)'],
        ['#ffffff', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)'],
        ['#000000', 'rgb(0, 0, 0)', 'rgb(255, 255, 255)'],
      ]) {
        const next = { ...scenario, routes: [{ ...scenario.routes[0], color }] }
        act(() => root.render(<InspectorPanel {...props} scenario={next}/>))
        const badges = [...container.querySelectorAll<HTMLElement>('.station-number')]
        expect(badges.map(badge => badge.textContent)).toEqual(['1', '2', '3'])
        for (const badge of badges) {
          expect(getComputedStyle(badge).backgroundColor).toBe(background)
          expect(getComputedStyle(badge).color).toBe(foreground)
        }
        expect(container.querySelector<HTMLElement>('.station-list')!.style.getPropertyValue('--route-color')).toBe(color ?? '#004A85')
        expect(container.querySelector('.station-list > button.selected')!.textContent).toContain('선 밖 역')
        expect(container.querySelectorAll('.station-list small')[0].textContent).toBe('기존 역 연결됨')
        expect(container.querySelectorAll('.station-list small')[1].textContent).toBe('연결 없음 (선 밖 역)')
      }
      act(() => container.querySelectorAll<HTMLButtonElement>('.station-list > button')[2].click())
      expect(props.onSelectStation).toHaveBeenCalledWith(2)
      expect(props.onDisconnect).not.toHaveBeenCalled()
    } finally { act(() => root.unmount()); container.remove() }
  })
}
