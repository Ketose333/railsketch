import { useEffect, useId, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import './Modal.css'

type Props = {
  title: string
  titleId?: string
  description?: string
  className?: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  closeLabel?: string
  closeOnBackdrop?: boolean
}

function focusableElements(dialog: HTMLElement): HTMLElement[] {
  const candidates = [...dialog.querySelectorAll<HTMLElement>('button, input:not([type="hidden"]), select, textarea, a[href], summary, [tabindex], [contenteditable="true"]')]
  const visible = candidates.filter(element => {
    if (element.matches(':disabled') || element.tabIndex < 0 || element.closest('[hidden], [inert]')) return false
    for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
      const style = getComputedStyle(ancestor)
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false
      if (ancestor instanceof HTMLDetailsElement && !ancestor.open) {
        const summary = [...ancestor.children].find(child => child.tagName === 'SUMMARY')
        if (!summary?.contains(element)) return false
      }
      if (ancestor === dialog) break
    }
    return true
  })
  return visible.filter(element => {
    if (element instanceof HTMLInputElement && element.type === 'radio' && element.name) {
      const group = visible.filter((candidate): candidate is HTMLInputElement => candidate instanceof HTMLInputElement && candidate.type === 'radio' && candidate.name === element.name && candidate.form === element.form)
      if ((group.find(candidate => candidate.checked) ?? group[0]) !== element) return false
    }
    return true
  })
}

export default function Modal({ title, titleId, description, className = '', children, footer, onClose, closeLabel = '닫기', closeOnBackdrop = true }: Props) {
  const generatedId = useId()
  const headingId = titleId ?? `modal-title-${generatedId}`, descriptionId = `modal-description-${generatedId}`
  const dialog = useRef<HTMLElement>(null), closeButton = useRef<HTMLButtonElement>(null)
  const latestClose = useRef(onClose); latestClose.current = onClose
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeButton.current?.focus()
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); latestClose.current(); return }
      if (event.key !== 'Tab' || !dialog.current) return
      const candidates = focusableElements(dialog.current), first = candidates[0], last = candidates.at(-1)
      const active = document.activeElement
      if (!candidates.length) { event.preventDefault(); dialog.current.focus(); return }
      if (!dialog.current.contains(active) || event.shiftKey && active === first || !event.shiftKey && active === last) {
        event.preventDefault(); (event.shiftKey ? last : first)?.focus()
      }
    }
    window.addEventListener('keydown', handleKey, true)
    return () => { window.removeEventListener('keydown', handleKey, true); if (opener?.isConnected) opener.focus() }
  }, [])
  return <div className="modal-backdrop" onMouseDown={event => {
    if (event.target === event.currentTarget && closeOnBackdrop) { event.preventDefault(); latestClose.current() }
  }}>
    <section ref={dialog} className={`modal ${className}`.trim()} role="dialog" aria-modal="true" aria-labelledby={headingId} aria-describedby={description ? descriptionId : undefined} tabIndex={-1}>
      <header className="modal-header"><div><h2 id={headingId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div><button ref={closeButton} type="button" className="icon-button" aria-label={closeLabel} title={closeLabel} onClick={() => latestClose.current()}><X size={18} aria-hidden="true"/></button></header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-footer">{footer}</footer>}
    </section>
  </div>
}
