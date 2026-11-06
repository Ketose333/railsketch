import { useEffect, useRef, type RefObject } from 'react'
import type { Map as MapInstance } from 'maplibre-gl'

export function shortcutBlocked(event: KeyboardEvent): boolean {
  const target = event.target instanceof Element ? event.target : null
  return event.defaultPrevented || event.isComposing || event.keyCode === 229 || !!target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="menu"], [aria-haspopup="menu"], [inert]') || !!document.querySelector('[role="dialog"], dialog[open]')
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
const PAN_BY_KEY: Record<string, [number, number]> = {
  ArrowUp: [0, 100], KeyW: [0, 100], w: [0, 100],
  ArrowLeft: [100, 0], KeyA: [100, 0], a: [100, 0],
  ArrowDown: [0, -100], KeyS: [0, -100], s: [0, -100],
  ArrowRight: [-100, 0], KeyD: [-100, 0], d: [-100, 0],
}
const keyboardEaseOut = (t: number) => t * (2 - t)

export function useEditorKeys(options: Options) {
  const latest = useRef(options)
  latest.current = options
  useEffect(() => {
    let pointerHeld = false
    const holdPointer = () => { pointerHeld = true }
    const releasePointer = () => { pointerHeld = false }
    const onKey = (event: KeyboardEvent) => {
      if (shortcutBlocked(event)) return
      const panKey = /^Key[WASD]$/.test(event.code) ? event.code : event.key
      const offset = PAN_BY_KEY[panKey]
      if (offset && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        event.preventDefault()
        event.stopPropagation()
        if (!pointerHeld && !latest.current.dragging.current) {
          const map = latest.current.mapRef.current
          map?.easeTo({
            duration: 300,
            easeId: 'keyboardHandler',
            easing: keyboardEaseOut,
            zoom: map.getZoom(),
            bearing: map.getBearing(),
            pitch: map.getPitch(),
            offset,
            center: map.getCenter(),
          }, { originalEvent: event })
        }
        return
      }
      if (event.altKey || pointerHeld || latest.current.dragging.current) return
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
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', holdPointer)
    window.addEventListener('mouseup', releasePointer)
    window.addEventListener('blur', releasePointer)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', holdPointer); window.removeEventListener('mouseup', releasePointer); window.removeEventListener('blur', releasePointer) }
  }, [])
}
