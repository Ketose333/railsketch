import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Download, FolderOpen, ImageDown, Upload, type LucideIcon } from 'lucide-react'

type Props = { onOpen: () => void; onImport: () => void; onExportJson: () => void; onExportImage: () => void }

/**
 * 상단 파일 동작 메뉴(#85). 열기·가져오기·JSON/이미지 내보내기를 한 버튼 아래로 모은다. 저장은 바깥에 단독으로 둔다.
 * 키보드: 열면 첫 항목에 포커스, ↑↓·Home·End 이동, Escape는 닫고 버튼으로 복귀, Tab은 닫기. 바깥을 누르면 닫는다.
 */
export default function FileMenu({ onOpen, onImport, onExportJson, onExportImage }: Props) {
  const [open, setOpen] = useState(false)
  // 상단 동작 줄은 좁은 화면에서 가로로 스크롤되고 흐림 효과(backdrop-filter)가 고정 위치의 기준을 바꾸므로,
  // 메뉴는 body 에 포털로 띄우고 버튼 좌표에 맞춘다(잘림·화면 밀림 방지).
  const [anchor, setAnchor] = useState({ top: 0, left: 0 })
  const trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null)
  const items: { id: string; label: string; icon: LucideIcon; onSelect: () => void }[] = [
    { id: 'open', label: '작업 열기', icon: FolderOpen, onSelect: onOpen },
    { id: 'import', label: '가져오기', icon: Upload, onSelect: onImport },
    { id: 'json', label: 'JSON 내보내기', icon: Download, onSelect: onExportJson },
    { id: 'image', label: '이미지로 내보내기', icon: ImageDown, onSelect: onExportImage },
  ]
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])
  const place = () => {
    const rect = trigger.current?.getBoundingClientRect()
    if (rect) setAnchor({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)) })
  }
  const close = (focus: boolean) => { setOpen(false); if (focus) trigger.current?.focus() }
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const go = (index: number) => { event.preventDefault(); buttons[(index + buttons.length) % buttons.length]?.focus() }
    if (event.key === 'ArrowDown') go(at + 1)
    else if (event.key === 'ArrowUp') go(at - 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(buttons.length - 1)
    else if (event.key === 'Escape') { event.preventDefault(); close(true) }
    else if (event.key === 'Tab') setOpen(false)
  }
  return <div className="file-menu">
    <button ref={trigger} type="button" className="action" aria-haspopup="menu" aria-expanded={open} aria-controls="file-menu-list" title="파일" onClick={() => { if (!open) place(); setOpen(value => !value) }}
      onKeyDown={event => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); place(); setOpen(true) } }}>
      <FolderOpen size={16} aria-hidden="true"/><span>파일</span><ChevronDown size={14} aria-hidden="true" className="file-menu-caret"/>
    </button>
    {open && createPortal(<div ref={menu} id="file-menu-list" className="file-menu-list" role="menu" aria-label="파일" style={{ top: anchor.top, left: anchor.left }} onKeyDown={onKey}>
      {items.map(item => <button key={item.id} type="button" role="menuitem" title={item.label} onClick={() => { close(false); item.onSelect() }}><item.icon size={16} aria-hidden="true"/><span>{item.label}</span></button>)}
    </div>, document.body)}
  </div>
}
