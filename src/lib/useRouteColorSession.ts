import { useCallback, useRef, type RefObject } from 'react'
import { recolorRoute, type History } from './history'
import type { Scenario } from '../types'

/**
 * 가상 노선 색상 선택을 history 에 연결한다(#59).
 * 한 번의 선택(연속 input → change/blur) 동안의 입력은 하나의 undo 단계로 묶고,
 * reset 은 선택 종료뿐 아니라 undo·redo·파일 교체·다른 편집에서도 불러 세션이 다시 이어 붙지 않게 한다.
 */
export function useRouteColorSession(historyRef: RefObject<History>, setHistory: (history: History) => void, onError: (message: string) => void) {
  const session = useRef<Scenario | null>(null)
  const change = useCallback((color: string) => {
    try {
      const advanced = recolorRoute(historyRef.current, color, session.current)
      if (!advanced) return
      historyRef.current = advanced
      session.current = advanced.current
      setHistory(advanced)
    } catch (error) { onError(error instanceof Error ? error.message : '노선 색상을 바꾸지 못했습니다.') }
  }, [historyRef, setHistory, onError])
  const reset = useCallback(() => { session.current = null }, [])
  return { change, reset }
}
