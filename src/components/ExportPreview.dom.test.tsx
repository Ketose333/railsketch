// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ExportImageDialog from './ExportImageDialog'
import type { ExportResult } from '../lib/routeImageExport'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement, root: Root
const result = (name: string): ExportResult => ({ blob: new Blob([name], { type: 'image/svg+xml' }), filename: `${name}.svg`, size: { width: 1200, height: 675 } })
beforeEach(() => {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }))
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals() })
const click = (selector: string) => act(() => (host.querySelector(selector) as HTMLElement).click())

it('previews the prepared file, zooms it and saves the identical blob without making it again', async () => {
  const file = result('same'), onPreview = vi.fn(async () => file), onExport = vi.fn()
  await act(async () => root.render(<ExportImageDialog blockReason={null} viewport={{ width: 1200, height: 675 }} busy={false} error={null} onPreview={onPreview} onExport={onExport} onClose={() => {}}/>))
  expect(onPreview).not.toHaveBeenCalled()
  await act(async () => click('input[value="schematic"]'))
  expect(host.querySelector('img[alt="내보낼 노선도 미리보기"]')?.getAttribute('src')).toBe('blob:preview')
  click('[aria-label="미리보기 확대"]')
  expect(host.querySelector('.export-preview-image')?.getAttribute('style')).toContain('150%')
  click('[aria-label="미리보기 맞춤"]')
  click('.export-save')
  expect(onPreview).toHaveBeenCalledOnce()
  expect(onExport.mock.calls[0][1]).toBe(file)
  act(() => root.render(null))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
})

it('aborts old options and ignores late results after switching scope or closing', async () => {
  const requests: { signal: AbortSignal; resolve: (r: ExportResult) => void }[] = []
  const onPreview = vi.fn((_options, signal: AbortSignal) => new Promise<ExportResult>(resolve => requests.push({ signal, resolve })))
  await act(async () => root.render(<ExportImageDialog blockReason={null} viewport={{ width: 1200, height: 675 }} busy={false} error={null} onPreview={onPreview} onExport={() => {}} onClose={() => {}}/>))
  await act(async () => click('input[value="schematic"]'))
  expect((host.querySelector('.export-save') as HTMLButtonElement).disabled).toBe(true)
  await act(async () => click('input[value="network"]'))
  expect(requests[0].signal.aborted).toBe(true)
  await act(async () => requests[0].resolve(result('old')))
  expect(URL.createObjectURL).not.toHaveBeenCalled()
  act(() => root.render(null))
  expect(requests[1].signal.aborted).toBe(true)
  await act(async () => requests[1].resolve(result('closed')))
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})

it('shows a generation failure and retries without allowing an unseen file to be saved', async () => {
  const onPreview = vi.fn().mockRejectedValueOnce(Error('배치 공간이 부족합니다.')).mockResolvedValue(result('retry'))
  await act(async () => root.render(<ExportImageDialog blockReason={null} viewport={{ width: 1200, height: 675 }} busy={false} error={null} onPreview={onPreview} onExport={() => {}} onClose={() => {}}/>))
  await act(async () => click('input[value="schematic"]'))
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('배치 공간이 부족합니다.')
  expect((host.querySelector('.export-save') as HTMLButtonElement).disabled).toBe(true)
  await act(async () => click('[aria-label="미리보기 다시 만들기"]'))
  expect(host.querySelector('img')).not.toBeNull()
  expect((host.querySelector('.export-save') as HTMLButtonElement).disabled).toBe(false)
})
