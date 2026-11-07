import { useCallback, useEffect, useRef, useState } from 'react'
import { routeAlignment } from './alignment'
import { isRoadAbort, RoadRouteError, type RoadPhase } from './roads'
import type { Coordinate, Scenario } from '../types'

export type RoadStatus = { segment: number; phase: RoadPhase } | null
export type RoadFollowOptions = {
  scenario: Scenario
  segment: number | null
  theme: string
  find: (a: Coordinate, b: Coordinate, signal: AbortSignal, onPhase: (phase: RoadPhase) => void) => Promise<Coordinate[]>
  /** 원 Scenario 참조(base)가 아직 현재일 때만 적용한다. 적용했으면 true 또는 알릴 문구, 아니면 false. */
  apply: (segment: number, path: Coordinate[], base: Scenario) => boolean | string
  onMessage: (message: string) => void
}
type Job = { controller: AbortController; scenario: Scenario; segment: number; theme: string }

export const ROAD_STALE_MESSAGE = '편집, 선택, 화면 변경으로 도로 경로 찾기를 취소했습니다. 원본을 유지합니다.'
export const ROAD_CANCEL_MESSAGE = '도로 경로 찾기를 취소했습니다. 원본을 유지합니다.'
export const ROAD_APPLIED_MESSAGE = '도로 참고 경로를 적용했습니다. 공식 선형이나 설계 적합 인증이 아니며, 직선이나 곡선을 누르면 해제됩니다.'

/**
 * 선택 구간의 도로 따라가기 요청을 하나만 유지한다(#59).
 * 편집·undo·새 파일·다른 선택·테마 변경·언마운트·새 요청이 생기면 진행 중 요청을 취소하고,
 * 늦게 끝난 결과는 원 Scenario 참조·선택 구간·요청 세대가 모두 그대로일 때만 적용한다.
 */
export function useRoadFollow(options: RoadFollowOptions) {
  const [status, setStatus] = useState<RoadStatus>(null)
  const job = useRef<Job | null>(null)
  const latest = useRef(options)
  latest.current = options

  const cancel = useCallback((message?: string) => {
    const current = job.current
    if (!current) return
    job.current = null
    current.controller.abort()
    setStatus(null)
    if (message) latest.current.onMessage(message)
  }, [])

  useEffect(() => {
    const current = job.current
    if (current && (current.scenario !== options.scenario || current.segment !== options.segment || current.theme !== options.theme)) cancel(ROAD_STALE_MESSAGE)
  }, [options.scenario, options.segment, options.theme, cancel])

  useEffect(() => () => { job.current?.controller.abort(); job.current = null }, [])

  const start = useCallback(async () => {
    const { scenario, segment, theme } = latest.current
    if (segment === null) return
    cancel()
    let a: Coordinate, b: Coordinate
    try {
      const alignment = routeAlignment(scenario.routes[0])
      a = alignment.anchors[segment]
      b = alignment.anchors[segment + 1]
      if (!a || !b) throw Error('구간을 다시 선택해 주세요.')
    } catch (error) { latest.current.onMessage(error instanceof Error ? error.message : '구간을 다시 선택해 주세요.'); return }
    const current: Job = { controller: new AbortController(), scenario, segment, theme }
    job.current = current
    setStatus({ segment, phase: 'index' })
    const isCurrent = () => {
      const now = latest.current
      return job.current === current && !current.controller.signal.aborted && now.scenario === scenario && now.segment === segment && now.theme === theme
    }
    try {
      const path = await latest.current.find(a, b, current.controller.signal, phase => { if (job.current === current) setStatus({ segment, phase }) })
      if (!isCurrent()) return
      job.current = null
      setStatus(null)
      const applied = latest.current.apply(segment, path, scenario)
      if (applied) latest.current.onMessage(typeof applied === 'string' ? applied : ROAD_APPLIED_MESSAGE)
    } catch (error) {
      // 취소 여부를 먼저 판별한 뒤, 실패한 요청에 남은 하위 작업(다른 타일 fetch 등)을 중단한다.
      const cancelled = isRoadAbort(error, current.controller.signal)
      current.controller.abort()
      if (job.current !== current) return
      job.current = null
      setStatus(null)
      if (cancelled) return
      latest.current.onMessage(error instanceof RoadRouteError ? error.message : '도로 경로를 찾지 못했습니다. 원본을 유지합니다.')
    }
  }, [cancel])

  return { status, start, cancel }
}
