import { expect, it } from 'vitest'
import { activeRouteView, persistedRouteOrder } from './activeRoute'
import { blankScenario, cloneScenario, parseScenario } from './scenario'
import { pushHistory, undoHistory, redoHistory } from './history'
it('keeps route selection transient and original ordering through edit undo/redo/export', () => {
  const original = blankScenario('fixture')
  original.routes.push({ ...structuredClone(original.routes[0]), id: 'second', name: 'second' })
  const before = JSON.stringify(original), view = activeRouteView(original, 'second')
  expect(view.routes[0].id).toBe('second')
  expect(activeRouteView(original, 'second')).toBe(view)
  expect(JSON.stringify(original)).toBe(before)
  expect(persistedRouteOrder(view, original)).toBe(original)
  const edited = cloneScenario(view); edited.routes[0].name = 'changed'; edited.routes[0].color = '#123456'
  const next = persistedRouteOrder(edited, original)
  expect(next.routes.map(r => r.id)).toEqual(original.routes.map(r => r.id))
  expect(next.routes[1]).toMatchObject({ name: 'changed', color: '#123456' })
  expect(next.routes[0]).toEqual(original.routes[0])
  const history = pushHistory({ past: [], current: original, future: [] }, next)
  expect(undoHistory(history).current).toBe(original)
  expect(redoHistory(undoHistory(history)).current).toBe(next)
  expect(parseScenario(JSON.parse(JSON.stringify(next)))).toEqual(next)
})
