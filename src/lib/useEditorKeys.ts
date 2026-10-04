import { useEffect, useRef, type RefObject } from 'react'
import type { Map as MapInstance } from 'maplibre-gl'

export function shortcutBlocked(event: KeyboardEvent): boolean {
  const target = event.target instanceof Element ? event.target : null
  return event.defaultPrevented || event.isComposing || event.keyCode === 229 || !!target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [inert]') || !!document.querySelector('[role="dialog"], dialog[open]')
}

type Mode = 'select' | 'draw' | 'station' | 'connect'
type Options = { mapRef: RefObject<MapInstance | null>; undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean; viewing: boolean; dragging: RefObject<unknown>; setMode?: (mode: Mode) => void; canDelete?: boolean; onDelete?: () => void }

const TOOL_BY_CODE: Record<string, Mode> = {
  Digit1: 'select', Numpad1: 'select', KeyZ: 'select',
  Digit2: 'draw', Numpad2: 'draw', KeyX: 'draw',
  Digit3: 'station', Numpad3: 'station', KeyC: 'station',
  Digit4: 'connect', Numpad4: 'connect', KeyV: 'connect',
}
const TOOL_BY_KEY: Record<string, Mode> = { '1': 'select', '2': 'draw', '3': 'station', '4': 'connect', z: 'select', x: 'draw', c: 'station', v: 'connect' }
export function useEditorKeys(options: Options) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    let pointerHeld = false
    const holdPointer = () => { pointerHeld = true }
    const releasePointer = () => { pointerHeld = false }
    const onKey = (event: KeyboardEvent) => {
      if (shortcutBlocked(event) || event.altKey || pointerHeld || latest.current.dragging.current) return
      const key = event.key.toLowerCase()
      if (event.ctrlKey || event.metaKey) {
        if (event.ctrlKey && event.metaKey || event.repeat || latest.current.viewing) return
        const action = key === 'z' ? event.shiftKey ? 'redo' : 'undo' : key === 'y' && event.ctrlKey && !event.shiftKey ? 'redo' : null
        if (!action) return
        event.preventDefault()
        if (action === 'undo' ? latest.current.canUndo : latest.current.canRedo) latest.current[action]()
        return
      }
      if (event.shiftKey) return
      const tool = TOOL_BY_CODE[event.code] ?? TOOL_BY_KEY[key]
      if (!event.repeat && tool && !latest.current.viewing) {
        event.preventDefault()
        latest.current.setMode?.(tool)
        return
      }
      if (!event.repeat && key === 'delete' && !latest.current.viewing && latest.current.canDelete && latest.current.onDelete) {
        event.preventDefault()
        latest.current.onDelete()
        return
      }
      const offset: Record<string, [number, number]> = { w: [0, -80], a: [-80, 0], s: [0, 80], d: [80, 0] }
      const map = latest.current.mapRef.current
      const panKey = /^Key[WASD]$/.test(event.code) ? event.code.slice(3).toLowerCase() : key
      if (offset[panKey] && map) { event.preventDefault(); map.panBy(offset[panKey], { duration: 0 }) }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', holdPointer)
    window.addEventListener('mouseup', releasePointer)
    window.addEventListener('blur', releasePointer)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('mousedown', holdPointer); window.removeEventListener('mouseup', releasePointer); window.removeEventListener('blur', releasePointer) }
  }, [])
}
