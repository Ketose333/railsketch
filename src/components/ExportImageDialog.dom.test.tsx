// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExportImageDialog, { type ExportImageOptions } from './ExportImageDialog'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let host: HTMLDivElement
let root: Root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })

function render(props: Partial<Parameters<typeof ExportImageDialog>[0]> = {}) {
  const onExport = vi.fn<(options: ExportImageOptions) => void>()
  const onClose = vi.fn()
  act(() => root.render(<ExportImageDialog blockReason={null} viewport={{ width: 1366, height: 768 }} busy={false} error={null} onExport={onExport} onClose={onClose} {...props}/>))
  return { onExport, onClose }
}
const button = (label: string) => [...host.querySelectorAll('button')].find(item => item.textContent?.includes(label))!

describe('export image dialog (#65)', () => {
  it('keeps keyboard focus inside the dialog and restores its opener on close', () => {
    const opener = document.createElement('button'); document.body.append(opener); opener.focus()
    try {
      render()
      const first = host.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
      const last = host.querySelector<HTMLButtonElement>('.export-save')!
      act(() => { last.focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', cancelable: true })) })
      expect(document.activeElement).toBe(first)
      act(() => { first.focus(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true })) })
      expect(document.activeElement).toBe(last)
      act(() => root.render(null))
      expect(document.activeElement).toBe(opener)
    } finally { opener.remove() }
  })

  it('lists the four presets with their pixel sizes and defaults to X with the baseline shown', () => {
    render()
    const presets = [...host.querySelectorAll('.export-preset')].map(item => item.textContent)
    expect(presets).toEqual(['X(트위터)16:91200×675', '인스타그램 세로4:51080×1350', '정사각1:11080×1080', '고해상도현재 비율 2배2732×1536'])
    expect((host.querySelector('input[value="x"]') as HTMLInputElement).checked).toBe(true)
    const boxes = [...host.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[]
    expect(boxes.map(item => [item.parentElement!.textContent, item.checked])).toEqual([['기준망 함께 표시(흐리게)', true]])
    expect(host.querySelector('[role="dialog"]')!.getAttribute('aria-modal')).toBe('true')
    expect(host.textContent).not.toContain('시나리오 이름 표시')
  })

  it('sends the chosen preset and options', () => {
    const { onExport } = render()
    act(() => (host.querySelector('input[value="instagram"]') as HTMLInputElement).click())
    act(() => (host.querySelectorAll('input[type="checkbox"]')[0] as HTMLInputElement).click())
    act(() => button('PNG 저장').click())
    expect(onExport).toHaveBeenCalledWith({ preset: 'instagram', includeBaseline: false, mode: 'map', scope: 'route', format: 'png' })
  })

  it('disables saving with the reason for an empty route', () => {
    const { onExport } = render({ blockReason: '노선을 먼저 그려 주세요.' })
    expect(host.textContent).toContain('노선을 먼저 그려 주세요.')
    expect(button('PNG 저장').disabled).toBe(true)
    act(() => button('PNG 저장').click())
    expect(onExport).not.toHaveBeenCalled()
  })

  it('shows schematic exclusions and sends the chosen mode without map-only options', () => {
    const { onExport } = render({ excludedStationCount: 3 })
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('선 밖 역 3개는 제외합니다.')
    expect(host.textContent).not.toContain('기준망 함께 표시')
    expect(host.textContent).not.toContain('시나리오 이름 표시')
    expect(host.querySelectorAll('input[type="checkbox"]')).toHaveLength(0)
    expect(host.querySelector('legend.visually-hidden')).toBeNull()
    expect((host.querySelector('input[name="export-format"][value="svg"]') as HTMLInputElement).checked).toBe(true)
    act(() => button('SVG 저장').click())
    expect(onExport).toHaveBeenCalledWith({ preset: 'x', includeBaseline: true, mode: 'schematic', scope: 'route', format: 'svg' })
  })

  it('blocks only the active mode and preserves map defaults when switching back', () => {
    render({ schematicBlockReason: '선에 붙은 정차역이 2개 이상 필요합니다.' })
    expect(button('PNG 저장').disabled).toBe(false)
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    expect(button('SVG 저장').disabled).toBe(true)
    expect(host.textContent).toContain('선에 붙은 정차역이 2개 이상 필요합니다.')
    act(() => (host.querySelector('input[value="map"]') as HTMLInputElement).click())
    expect(button('PNG 저장').disabled).toBe(false)
    expect((host.querySelector('input[type="checkbox"]') as HTMLInputElement).checked).toBe(true)
  })

  it('exports the whole network even when the selected route is empty, and checks that scope independently', () => {
    const { onExport } = render({ blockReason: '선택 노선이 비었습니다.', schematicBlockReason: '선택 노선에 정차역이 부족합니다.', networkBlockReason: null, networkSchematicBlockReason: null, networkExcludedStationCount: 2, networkExcludedRouteCount: 1, routeCount: 3 })
    expect(button('PNG 저장').disabled).toBe(true)
    act(() => (host.querySelector('input[value="network"]') as HTMLInputElement).click())
    expect(button('PNG 저장').disabled).toBe(false)
    expect(host.textContent).toContain('전체 가상망 (3개 노선)')
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('선 밖 역 2개는 제외합니다.')
    expect(host.textContent).toContain('정차역이 2개 미만인 노선 1개는 제외합니다.')
    act(() => button('SVG 저장').click())
    expect(onExport).toHaveBeenCalledWith({ preset: 'x', includeBaseline: true, mode: 'schematic', scope: 'network', format: 'svg' })
  })

  it('offers the highlight scope only for schematics of two or more routes and falls back to the selected route for maps (#93)', () => {
    const { onExport } = render({ highlightBlockReason: null, routeCount: 2 })
    expect(host.querySelector('input[value="highlight"]')).toBeNull()
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    act(() => (host.querySelector('input[value="highlight"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('선택 노선만 노선색으로 강조')
    act(() => button('SVG 저장').click())
    expect(onExport).toHaveBeenCalledWith({ preset: 'x', includeBaseline: true, mode: 'schematic', scope: 'highlight', format: 'svg' })
    act(() => (host.querySelector('input[value="map"]') as HTMLInputElement).click())
    expect(host.querySelector('input[value="highlight"]')).toBeNull()
    expect((host.querySelector('input[value="route"]') as HTMLInputElement).checked).toBe(true)
  })

  it('reports network-wide exclusions for the highlight scope (#93 리뷰)', () => {
    render({ routeCount: 3, highlightBlockReason: null, excludedStationCount: 0, networkExcludedStationCount: 2, networkExcludedRouteCount: 1 })
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    act(() => (host.querySelector('input[value="highlight"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('선 밖 역 2개는 제외합니다.')
    expect(host.textContent).toContain('정차역이 2개 미만인 노선 1개는 제외합니다.')
  })

  it('hides the highlight scope for a single route (#93)', () => {
    render({ routeCount: 1 })
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    expect(host.querySelector('input[value="highlight"]')).toBeNull()
  })

  it('shows the highlight block reason when it cannot be drawn (#93)', () => {
    render({ routeCount: 3, highlightBlockReason: '강조할 선택 노선에 선 위 정차역이 2개 이상 있어야 합니다.' })
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    act(() => (host.querySelector('input[value="highlight"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('강조할 선택 노선에 선 위 정차역이 2개 이상 있어야 합니다.')
    expect(button('SVG 저장').disabled).toBe(true)
  })

  it('lets the user choose PNG for a schematic and resets map output to PNG', () => {
    const { onExport } = render()
    expect(host.querySelector('input[name="export-format"]')).toBeNull()
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    expect(host.textContent).toContain('SVG (확대·편집)')
    act(() => (host.querySelector('input[name="export-format"][value="png"]') as HTMLInputElement).click())
    act(() => button('PNG 저장').click())
    expect(onExport).toHaveBeenLastCalledWith({ preset: 'x', includeBaseline: true, mode: 'schematic', scope: 'route', format: 'png' })
    act(() => (host.querySelector('input[value="svg"]') as HTMLInputElement).click())
    act(() => (host.querySelector('input[value="map"]') as HTMLInputElement).click())
    expect(host.querySelector('input[name="export-format"]')).toBeNull()
    act(() => button('PNG 저장').click())
    expect(onExport).toHaveBeenLastCalledWith({ preset: 'x', includeBaseline: true, mode: 'map', scope: 'route', format: 'png' })
  })

  it('disables format choices during creation and keeps cancellation available', () => {
    render()
    act(() => (host.querySelector('input[value="schematic"]') as HTMLInputElement).click())
    const { onClose } = render({ busy: true })
    expect(host.querySelectorAll('input[name="export-format"]')).toHaveLength(2)
    expect([...host.querySelectorAll('input[name="export-format"]')].every(input => input.matches(':disabled'))).toBe(true)
    expect(button('만드는 중').disabled).toBe(true)
    act(() => button('만들기 취소').click())
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('lets the user cancel while an image is being made', () => {
    const { onClose, onExport } = render({ busy: true })
    expect(button('만드는 중').disabled).toBe(true)
    expect(button('만들기 취소').disabled).toBe(false)
    act(() => button('만들기 취소').click())
    expect(onClose).toHaveBeenCalledTimes(1)
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(onClose).toHaveBeenCalledTimes(2)
    expect(onExport).not.toHaveBeenCalled()
  })

  it('labels the high-resolution preset by its capped real size', () => {
    render({ viewport: { width: 3000, height: 1600 } })
    expect(host.querySelectorAll('.export-preset')[3].textContent).toBe('고해상도현재 비율, 긴 변 최대 4096px4096×2185')
  })

  it('shows progress and errors, and closes on Escape when idle', () => {
    const { onClose } = render({ error: '지도 타일을 제때 읽지 못했습니다.' })
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('지도 타일을 제때 읽지 못했습니다.')
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(onClose).toHaveBeenCalled()
  })
})
