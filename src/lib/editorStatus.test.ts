import { describe, expect, it } from 'vitest'
import { blankScenario } from './scenario'
import { freeCenter, isOccluded, limitMeter, overlayPadding, saveStatus, scenarioKey } from './editorStatus'

describe('save status (#85)', () => {
  const base = blankScenario('2026-11-06')
  const edited = { ...base, updatedAt: '2026-11-06T05:00:00.000Z' }
  it('shows saved with the local time only when the current scenario is the stored one', () => {
    const status = saveStatus(base, { key: scenarioKey(base), savedAt: '2026-11-06T05:32:00.000Z', source: 'saved' })
    expect(status.tone).toBe('saved')
    expect(status.text).toMatch(/^저장됨 · \d{1,2}:\d{2}$/)
  })
  it('marks any later edit as unsaved and an untouched new scenario as nothing to report', () => {
    expect(saveStatus(edited, { key: scenarioKey(base), savedAt: '2026-11-06T05:32:00.000Z', source: 'saved' })).toEqual({ tone: 'dirty', text: '저장 안 된 변경' })
    expect(saveStatus(base, { key: scenarioKey(base), savedAt: null, source: 'new' })).toEqual({ tone: 'none', text: '' })
    expect(saveStatus(edited, { key: scenarioKey(base), savedAt: null, source: 'new' })).toEqual({ tone: 'dirty', text: '저장 안 된 변경' })
  })
  it('reminds that an imported file is not yet kept in this browser', () => {
    expect(saveStatus(base, { key: scenarioKey(base), savedAt: null, source: 'imported' })).toEqual({ tone: 'unsaved', text: '브라우저에 저장 전' })
  })
  it('treats another scenario with the same timestamp as different', () => {
    expect(scenarioKey(base)).not.toBe(scenarioKey({ ...base, id: 'other' }))
  })
})

describe('limit meter (#85)', () => {
  it('reports usage and warns from 90 %', () => {
    expect(limitMeter(4, 500)).toEqual({ text: '4/500', warn: false, full: false })
    expect(limitMeter(450, 500)).toEqual({ text: '450/500', warn: true, full: false })
    expect(limitMeter(500, 500)).toEqual({ text: '500/500', warn: true, full: true })
  })
})

describe('map occlusion (#85)', () => {
  const container = { left: 0, top: 0, right: 1440, bottom: 1000, width: 1440, height: 1000 }
  const left = { left: 16, top: 80, right: 328, bottom: 984, width: 312, height: 904 }
  const right = { left: 1076, top: 80, right: 1424, bottom: 984, width: 348, height: 904 }
  it('pads the map by the side panels that cover it and ignores panels outside or across the whole map', () => {
    expect(overlayPadding(container, [left, right])).toEqual({ top: 0, bottom: 0, left: 328 + 16, right: 1440 - 1076 + 16 })
    expect(overlayPadding(container, [{ left: 0, top: 1100, right: 390, bottom: 1500, width: 390, height: 400 }])).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    expect(overlayPadding(container, [{ left: 0, top: 0, right: 1440, bottom: 1000, width: 1440, height: 1000 }])).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
    // #89 좁은 화면 하단 판: 지도 아래쪽을 덮는 높이만큼 아래 여백을 둔다(숨긴 패널의 0 상자는 무시).
    const phone = { left: 10, top: 124, right: 380, bottom: 780, width: 370, height: 656 }
    expect(overlayPadding(phone, [{ left: 10, top: 460, right: 380, bottom: 774, width: 370, height: 314 }, { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }])).toEqual({ top: 0, bottom: 780 - 460 + 16, left: 0, right: 0 })
    expect(overlayPadding(phone, [{ left: 10, top: 130, right: 380, bottom: 780, width: 370, height: 650 }])).toEqual({ top: 0, bottom: 0, left: 0, right: 0 })
  })
  it('finds the centre of the uncovered area and whether a point hides under a panel', () => {
    const padding = overlayPadding(container, [left, right])
    expect(freeCenter({ width: 1440, height: 1000 }, padding)).toEqual({ x: (344 + 1440 - 380) / 2, y: 500 })
    expect(isOccluded({ x: 200, y: 400 }, { width: 1440, height: 1000 }, padding)).toBe(true)
    expect(isOccluded({ x: 700, y: 400 }, { width: 1440, height: 1000 }, padding)).toBe(false)
    expect(isOccluded({ x: 700, y: -5 }, { width: 1440, height: 1000 }, padding)).toBe(true)
  })
})
