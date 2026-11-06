import type { Scenario } from '../types'

/**
 * 편집기 상태 표시(#85): 저장 상태, 한도, 지도를 덮는 패널을 피한 위치 계산. 화면 표시 전용이며 저장 자료를 바꾸지 않는다.
 */

/** 저장 기준. key 는 마지막으로 저장하거나 연 시나리오의 식별자와 수정 시각이다(모든 편집은 updatedAt 을 바꾼다). */
export type SaveBase = { key: string; savedAt: string | null; source: 'new' | 'saved' | 'imported' }
export type SaveStatus = { tone: 'saved' | 'dirty' | 'unsaved' | 'none'; text: string }

export const scenarioKey = (scenario: Pick<Scenario, 'id' | 'updatedAt'>) => `${scenario.id}|${scenario.updatedAt}`

/** 실제로 이 브라우저에 저장(또는 저장본을 연) 직후 그대로일 때만 '저장됨'. 계정·클라우드 저장처럼 보이는 표현은 쓰지 않는다. */
export function saveStatus(current: Pick<Scenario, 'id' | 'updatedAt'>, base: SaveBase): SaveStatus {
  if (scenarioKey(current) !== base.key) return { tone: 'dirty', text: '저장 안 된 변경' }
  if (base.source === 'saved' && base.savedAt) {
    const time = new Date(base.savedAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: false })
    return { tone: 'saved', text: `저장됨 · ${time}` }
  }
  if (base.source === 'imported') return { tone: 'unsaved', text: '브라우저에 저장 전' }
  return { tone: 'none', text: '' }
}

/** 한도 대비 사용량. 90% 이상이면 경고, 꽉 차면 full. */
export function limitMeter(used: number, max: number) {
  return { text: `${used}/${max}`, warn: used >= max * .9, full: used >= max }
}

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number }
export type Padding = { top: number; bottom: number; left: number; right: number }

/** 지도 위에 떠 있는 왼쪽·오른쪽 패널이 덮는 폭(가장자리 여유 16px 포함). 지도 밖 패널이나 지도 전체를 덮는 요소는 무시한다.
 *  좁은 화면의 하단 판(지도 폭에 가깝고 지도 아래 절반에 놓인 패널, #89)은 덮는 높이를 아래 여백으로 센다. */
export function overlayPadding(container: Box, panels: readonly Box[], margin = 16): Padding {
  const padding = { top: 0, bottom: 0, left: 0, right: 0 }
  for (const panel of panels) {
    const overlapsX = Math.min(panel.right, container.right) - Math.max(panel.left, container.left)
    const overlapsY = Math.min(panel.bottom, container.bottom) - Math.max(panel.top, container.top)
    if (overlapsX <= 0 || overlapsY <= 0) continue
    if (panel.width >= container.width * .6) {
      const sheet = (panel.top + panel.bottom) / 2 > (container.top + container.bottom) / 2 && panel.top > container.top && overlapsY < container.height * .75
      if (sheet) padding.bottom = Math.max(padding.bottom, container.bottom - panel.top + margin)
      continue
    }
    const center = (panel.left + panel.right) / 2 - container.left
    if (center < container.width / 2) padding.left = Math.max(padding.left, panel.right - container.left + margin)
    else padding.right = Math.max(padding.right, container.right - panel.left + margin)
  }
  return padding
}

/** 패널에 가리지 않는 영역의 가운데(지도 화면 픽셀). */
export function freeCenter(size: { width: number; height: number }, padding: Padding) {
  return { x: (padding.left + size.width - padding.right) / 2, y: (padding.top + size.height - padding.bottom) / 2 }
}

/** 화면 밖이거나 패널 아래에 있는지. */
export function isOccluded(point: { x: number; y: number }, size: { width: number; height: number }, padding: Padding) {
  return point.x < padding.left || point.x > size.width - padding.right || point.y < padding.top || point.y > size.height - padding.bottom
}
