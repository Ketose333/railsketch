import { describe, expect, it } from 'vitest'
import { DragClickGuard } from './dragClickGuard'

describe('map drag click suppression', () => {
  it('allows the next normal click after a drag released outside the map', () => {
    const guard = new DragClickGuard()
    guard.startGesture()
    guard.finishDrag(true) // window mouseup; no map click follows this outside release.
    guard.startGesture() // mousedown for the user's next draw/select action.
    expect(guard.consumeClick()).toBe(false)
  })
  it('suppresses only the click immediately following a moved drag inside the same gesture', () => {
    const guard = new DragClickGuard()
    guard.startGesture()
    guard.finishDrag(true)
    expect(guard.consumeClick()).toBe(true)
    guard.startGesture()
    expect(guard.consumeClick()).toBe(false)
  })
  it('does not suppress a simple click on an editing handle', () => {
    const guard = new DragClickGuard()
    guard.startGesture()
    guard.finishDrag(false)
    expect(guard.consumeClick()).toBe(false)
  })
})


it('화면 3px를 넘어야 드래그를 시작하며 매 제스처의 원점을 다시 잡는다', () => {
  const guard = new DragClickGuard()
  guard.startGesture({ x: 10, y: 10 })
  expect(guard.pastThreshold({ x: 12, y: 10 })).toBe(false)
  expect(guard.pastThreshold({ x: 12, y: 12 })).toBe(false)
  expect(guard.pastThreshold({ x: 13, y: 10 })).toBe(true)
  guard.finishDrag(false)
  expect(guard.consumeClick()).toBe(false)
  guard.startGesture({ x: 100, y: 100 })
  expect(guard.pastThreshold({ x: 101, y: 100 })).toBe(false)
})
