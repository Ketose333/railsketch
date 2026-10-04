// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useEditorKeys } from './useEditorKeys'
import type { Map } from 'maplibre-gl'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root, host: HTMLDivElement
const setMode = vi.fn(), onDelete = vi.fn()
function Harness() { useEditorKeys(options); return <><input/><textarea/><select/><div contentEditable/><button>지도</button></> }
const key = (value: string, init: KeyboardEventInit = {}, target: EventTarget = window) => { const event = new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...init }); target.dispatchEvent(event); return event }
beforeEach(async () => { vi.clearAllMocks(); options = { ...options, canUndo: true, canRedo: true, viewing: false, dragging: { current: null }, canDelete: true }; host = document.createElement('div'); document.body.append(host); root = createRoot(host); await act(async () => root.render(<Harness/>)) })
afterEach(async () => { await act(async () => root.unmount()); host.remove(); document.querySelectorAll('[role="dialog"]').forEach(node => node.remove()) })
it('Ctrl/Cmd+Z와 두 다시 실행 조합을 기존 이력에 전달한다', () => {
  expect(key('z', { ctrlKey: true }).defaultPrevented).toBe(true)
  key('z', { metaKey: true }); key('z', { metaKey: true, shiftKey: true }); key('y', { ctrlKey: true })
  expect(undo).toHaveBeenCalledTimes(2); expect(redo).toHaveBeenCalledTimes(2)
  key('z', { ctrlKey: true, repeat: true }); key('z', { ctrlKey: true, metaKey: true }); key('y', { metaKey: true })
  expect(undo).toHaveBeenCalledTimes(2); expect(redo).toHaveBeenCalledTimes(2)
})
})
it('입력·편집 가능한 영역·IME·dialog에서는 단축키를 가로채지 않는다', () => {
  key('z', { ctrlKey: true, isComposing: true }); key('w', { altKey: true })
  const dialog = document.createElement('div'); dialog.setAttribute('role', 'dialog'); document.body.append(dialog)
})
it('한글 배열에서도 입력창 밖 물리 WASD 키를 지원한다', () => {
  key('ㅈ', { code: 'KeyW' }); key('ㅁ', { code: 'KeyA' })
})
it('1–4와 Z/X/C/V는 같은 편집 도구를 고르고 Delete만 선택 삭제를 실행한다', async () => {
  const bindings: [string, string][] = [['Digit1', '1'], ['KeyX', 'ㅌ'], ['Numpad3', '3'], ['KeyV', 'ㅍ'], ['KeyZ', 'ㅋ'], ['Digit2', '2'], ['KeyC', 'ㅊ'], ['Numpad4', '4']]
  for (const [code, value] of bindings) key(value, { code })
  expect(setMode.mock.calls.map(([mode]) => mode)).toEqual(['select', 'draw', 'station', 'connect', 'select', 'draw', 'station', 'connect'])
  expect(key('Delete').defaultPrevented).toBe(true)
  expect(onDelete).toHaveBeenCalledTimes(1)
  key('Delete', { repeat: true })
  options = { ...options, canDelete: false }; await act(async () => root.render(<Harness/>)); key('Delete')
  options = { ...options, canDelete: true, viewing: true }; await act(async () => root.render(<Harness/>)); key('Delete'); key('1', { code: 'Digit1' })
  options = { ...options, viewing: false, dragging: { current: {} } }; await act(async () => root.render(<Harness/>)); key('Delete'); key('1', { code: 'Digit1' })
  expect(onDelete).toHaveBeenCalledTimes(1)
  expect(setMode).toHaveBeenCalledTimes(8)
})
it('드래그 임계값을 넘기기 전에도 마우스가 눌려 있으면 막고 blur에서 해제한다', () => {
  window.dispatchEvent(new MouseEvent('mousedown')); window.dispatchEvent(new MouseEvent('mouseup')); key('z', { ctrlKey: true }); expect(undo).toHaveBeenCalledTimes(1)
})
it('감상 중 이력은 고정하고 드래그 중 이동과 이력을 막으며 unmount 뒤 listener가 없다', async () => {
})
