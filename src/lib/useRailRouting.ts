import { useCallback, useEffect, useRef, useState } from 'react'
import type { Baseline } from './baseline'
import type { Scenario } from '../types'
import { loadRoutingNetwork, minimumTransferJourney, RAIL_LIMITS, RAIL_MESSAGES, RailRoutingError, type RailJourney, type RoutingNetwork } from './railRouting'

type Preview = { journey: RailJourney; network: RoutingNetwork; base: Scenario }
type Options = { scenario: Scenario; baseline: Baseline; theme: string; apply: (preview: Preview) => boolean }
export function useRailRouting(options: Options) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [preview, setPreview] = useState<Preview | null>(null)
  const latest = useRef(options); latest.current = options
  const job = useRef<{ controller: AbortController; base: Scenario; theme: string; baseline: Baseline } | null>(null)
  const cancel = useCallback(() => { job.current?.controller.abort(); job.current = null; setBusy(false); setPreview(null) }, [])
  useEffect(() => { cancel(); setError(null) }, [options.scenario, options.baseline, options.theme, cancel])
  useEffect(() => () => { job.current?.controller.abort(); job.current = null }, [])
  const search = useCallback(async (start: string, end: string) => {
    cancel(); setError(null)
    const { scenario: base, baseline, theme } = latest.current
    const current = { controller: new AbortController(), base, baseline, theme }; job.current = current; setBusy(true)
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; current.controller.abort() }, RAIL_LIMITS.timeoutMs)
    const fresh = () => job.current === current && !current.controller.signal.aborted && latest.current.scenario === base && latest.current.baseline === baseline && latest.current.theme === theme
    try {
      const network = await loadRoutingNetwork(baseline, current.controller.signal)
      const journey = await minimumTransferJourney(network, start, end, current.controller.signal)
      if (fresh()) setPreview({ journey, network, base })
    } catch (e) {
      if (job.current === current) setError(timedOut ? '운행 경로를 제때 찾지 못했습니다.' : current.controller.signal.aborted ? RAIL_MESSAGES.cancelled : e instanceof RailRoutingError ? e.message : RAIL_MESSAGES.insufficient)
    } finally { clearTimeout(timer); if (job.current === current) { job.current = null; setBusy(false) } }
  }, [cancel])
  const generate = () => {
    if (!preview || latest.current.scenario !== preview.base) return false
    return latest.current.apply(preview)
  }
  return { busy, error, preview, search, generate, cancel }
}
