import type { Scenario } from '../types'

const views = new WeakMap<Scenario, Map<string, Scenario>>()
const originals = new WeakMap<Scenario, Scenario>()
/** Compatibility view for single-route editing hooks. The persisted route order stays intact. */
export function activeRouteView(source: Scenario, activeId: string | null): Scenario {
  const route = source.routes.find(r => r.id === activeId)
  if (!route || route === source.routes[0]) return source
  let cache = views.get(source); if (!cache) { cache = new Map(); views.set(source, cache) }
  let view = cache.get(route.id)
  if (!view) { view = { ...source, routes: [route, ...source.routes.filter(r => r !== route)] }; cache.set(route.id, view); originals.set(view, source) }
  return view
}
/** Restore the source's ordering after an edit, preserving object identity for unmodified history snapshots. */
export function persistedRouteOrder(next: Scenario, source: Scenario): Scenario {
  const original = originals.get(next)
  if (original) return original
  const byId = new Map(next.routes.map(r => [r.id, r])), oldIds = new Set(source.routes.map(r => r.id))
  const routes = [...source.routes.flatMap(r => byId.has(r.id) ? [byId.get(r.id)!] : []), ...next.routes.filter(r => !oldIds.has(r.id))]
  return routes.every((r, i) => r === next.routes[i]) ? next : { ...next, routes }
}
