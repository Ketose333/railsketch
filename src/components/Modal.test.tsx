// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modal from './Modal'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let host: HTMLDivElement, root: Root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
function render(props: Partial<Parameters<typeof Modal>[0]> = {}) {
  const onClose = vi.fn()
  act(() => root.render(<Modal title="공통 대화상자" titleId="modal-test-title" description="대화상자 설명" onClose={onClose} {...props}><button>본문 작업</button>{props.children}</Modal>))
  return onClose
}
function key(value: string, shiftKey = false) { act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true })) }) }

describe('공통 Modal', () => {
  it('provides an accessible name and description and initially focuses the close control', () => {
    render()
    const dialog = host.querySelector('[role="dialog"]')!
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-labelledby')).toBe('modal-test-title')
    expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toBe('대화상자 설명')
    expect(document.activeElement).toBe(host.querySelector('[aria-label="닫기"]'))
  })

  it('wraps focus past disabled fieldsets, hidden and inert content, and closed details descendants', () => {
    render({ children: <><button>마지막 작업</button><fieldset disabled><input aria-label="비활성 필드"/></fieldset><div hidden><button>숨긴 작업</button></div><div inert><button>비활성 영역</button></div><div style={{ display: 'none' }}><button>서식 숨김</button></div><details><summary>계산 방법</summary><button>닫힌 설명 속 버튼</button></details></> })
    const close = host.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!, summary = host.querySelector('summary')!
    close.focus(); key('Tab', true)
    expect(document.activeElement).toBe(summary)
    key('Tab')
    expect(document.activeElement).toBe(close)
  })

  it('wraps both ways when focus moves outside the dialog', () => {
    render({ footer: <button>마지막 작업</button> })
    const close = host.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!, last = host.querySelector<HTMLButtonElement>('.modal-footer button')!
    const outside = document.createElement('button'); document.body.append(outside)
    try { outside.focus(); key('Tab'); expect(document.activeElement).toBe(close); outside.focus(); key('Tab', true); expect(document.activeElement).toBe(last) } finally { outside.remove() }
  })

  it('keeps a visible radio group reachable when its checked sibling is hidden', () => {
    render({ children: <><input type="radio" name="modal-choice" hidden defaultChecked/><input type="radio" name="modal-choice" aria-label="보이는 선택"/></> })
    key('Tab', true)
    expect(document.activeElement).toBe(host.querySelector('[aria-label="보이는 선택"]'))
  })

  it('uses the latest close callback for Escape without resetting focus on rerender', () => {
    const old = render(), latest = vi.fn()
    const button = host.querySelector<HTMLButtonElement>('.modal-body button')!; button.focus()
    act(() => root.render(<Modal title="공통 대화상자" onClose={latest}><button>본문 작업</button></Modal>))
    expect(document.activeElement).toBe(button)
    key('Escape')
    expect(old).not.toHaveBeenCalled(); expect(latest).toHaveBeenCalledOnce()
  })

  it('closes only from the empty backdrop and can block that action while keeping explicit cancellation', () => {
    const onClose = render()
    act(() => host.querySelector('.modal-body')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(onClose).not.toHaveBeenCalled()
    act(() => host.querySelector('.modal-backdrop')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(onClose).toHaveBeenCalledOnce()
    const busyClose = render({ closeOnBackdrop: false })
    act(() => host.querySelector('.modal-backdrop')!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(busyClose).not.toHaveBeenCalled()
    act(() => host.querySelector<HTMLButtonElement>('[aria-label="닫기"]')!.click())
    key('Escape')
    expect(busyClose).toHaveBeenCalledTimes(2)
  })

  it('restores the connected opener and removes its keyboard handler on cleanup', () => {
    const opener = document.createElement('button'); document.body.append(opener); opener.focus()
    const onClose = render()
    act(() => root.render(null))
    expect(document.activeElement).toBe(opener)
    key('Escape'); expect(onClose).not.toHaveBeenCalled()
    opener.remove()
  })
})
