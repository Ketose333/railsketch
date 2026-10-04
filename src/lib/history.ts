import { isRouteColor, routeColor } from './scenario'
import type { Scenario } from '../types'
export type History = { past: Scenario[]; current: Scenario; future: Scenario[] }
export function pushHistory(history: History, next: Scenario): History {
  return { past: [...history.past.slice(-49), history.current], current: next, future: [] }
}
export function undoHistory(history: History): History {
  return history.past.length ? { past: history.past.slice(0, -1), current: history.past.at(-1)!, future: [history.current, ...history.future] } : history
}
export function redoHistory(history: History): History {
  return history.future.length ? { past: [...history.past, history.current], current: history.future[0], future: history.future.slice(1) } : history
}
/** Called only after a successful edit; failed drag previews do not consume history. */
export function previewDrag(history: History, next: Scenario, original: Scenario, first: boolean): History {
  return { past: first ? [...history.past.slice(-49), original] : history.past, current: next, future: [] }
}
/**
 * 연속 입력(색상 선택기 드래그 등)을 한 번의 undo 로 묶는다.
 * 직전 병합 결과(mergeWith)가 아직 현재 상태이면 현재만 바꾸고, 그 사이 다른 편집·undo·redo 가 있었다면 새 단계로 쌓는다.
 */
export function mergeHistory(history: History, next: Scenario, mergeWith: Scenario | null): History {
  return mergeWith !== null && history.current === mergeWith ? { past: history.past, current: next, future: [] } : pushHistory(history, next)
}
/**
 * 가상 노선 색상을 바꾼다. 같은 색이면 null(기록하지 않음), 형식이 틀리면 오류.
 * session 은 이번 색상 선택에서 직전에 만든 상태이며, 그것이 아직 현재이면 같은 undo 단계로 묶는다.
 */
export function recolorRoute(history: History, color: string, session: Scenario | null, now: Date = new Date()): History | null {
  if (!isRouteColor(color)) throw Error('노선 색상은 #RRGGBB 형식이어야 합니다.')
  const current = history.current
  if (routeColor(current.routes[0]).toLowerCase() === color.toLowerCase()) return null
  const next: Scenario = { ...current, updatedAt: now.toISOString(), routes: current.routes.map((route, index) => index === 0 ? { ...route, color } : route) }
  return mergeHistory(history, next, session)
}
