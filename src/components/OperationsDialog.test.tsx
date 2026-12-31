// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OperationsDialog, { operationsCsv } from './OperationsDialog'
import type { Scenario, ScenarioRoute } from '../types'
import type { OperationsStudy } from '../lib/operationsAnalysis'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const evidence = { sourceName: '사용자 운행 검토안', sourceUrl: null, baseYear: 2026, note: '평일 첨두 가정' }
const route = (id: string): ScenarioRoute => ({ id, name: `${id} 노선`, geometry: { type: 'LineString', coordinates: [[127, 37], [127.01, 37]] }, stations: [{ id: `${id}1`, name: '시점', coordinate: [127, 37], along: { segment: 0, t: 0 } }, { id: `${id}2`, name: '종점', coordinate: [127.01, 37], along: { segment: 0, t: 1 } }] })
const routes = [route('r'), route('s')]
const makeStudy = (): OperationsStudy => ({ schemaVersion: 1, conditions: { serviceDate: '2026-10-18', periodStartMinutes: 420, periodEndMinutes: 480, accessMinutes: 4, egressMinutes: 3, transferWalkMinutes: 2, evidence: structuredClone(evidence) }, profiles: routes.map(r => ({ routeId: r.id, basis: { geometry: structuredClone(r.geometry), stations: r.stations.map(({ id, name, coordinate }) => ({ id, name, coordinate: structuredClone(coordinate) })) }, headwaySeconds: 300, dwellSeconds: 30, turnaroundStartSeconds: 60, turnaroundEndSeconds: 60, capacityPerTrain: 1000, serviceStartMinutes: 360, serviceEndMinutes: 1320, segments: [{ fromStationId: r.stations[0].id, toStationId: r.stations[1].id, forwardSeconds: 120, reverseSeconds: 180 }], evidence: structuredClone(evidence) })), snapshots: [] })
const scenario = (study?: OperationsStudy): Scenario => ({ schemaVersion: 1, id: 'audit', name: '운행 검토', updatedAt: '2026-10-18T00:00:00.000Z', dataVersion: 'test-2026', routes: structuredClone(routes), ...(study ? { operationalStudy: study } : {}) })
let host: HTMLDivElement, root: Root
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
function render(value = scenario()) {
  const onApply = vi.fn<(study: OperationsStudy) => void>(), onClose = vi.fn()
  act(() => root.render(<OperationsDialog scenario={value} onApply={onApply} onClose={onClose}/>))
  return { onApply, onClose }
}
const button = (label: string) => [...host.querySelectorAll('button')].find(n => n.textContent === label)!
function input(label: string, value: string) { act(() => { const node = host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })) }) }
function select(label: string, value: string) { act(() => { const node = host.querySelector(`[aria-label="${label}"]`) as HTMLSelectElement; node.value = value; node.dispatchEvent(new Event('change', { bubbles: true })) }) }

describe('운행·대안 분석 대화상자', () => {
  it('opens saved journeys first and shows both faster and slower trips with reasons', () => {
    const study = { ...makeStudy(), journeys: [
      { id: 'long', label: '장거리 통행', origin: { routeId: 'r', stationId: 'r1' }, destination: { routeId: 'r', stationId: 'r2' } },
      { id: 'short', label: '생활권 통행', origin: { routeId: 's', stationId: 's1' }, destination: { routeId: 's', stationId: 's2' } },
    ] }
    study.snapshots.push({ label: '기준안', capturedAt: '2026-11-02T00:00:00.000Z', dataVersion: 'test-2026', profiles: structuredClone(study.profiles), routeNames: { r: 'r 노선', s: 's 노선' } })
    study.profiles[0].headwaySeconds = 600
    study.profiles[1].headwaySeconds = 120
    render(scenario(study))
    expect(host.querySelector('.modal-body > :first-child')?.textContent).toContain('어떤 통행이 달라졌나요?')
    expect(host.querySelectorAll('.operations-journey-card')).toHaveLength(2)
    expect(host.querySelector('[data-change="slower"]')?.textContent).toContain('대기')
    expect(host.querySelector('[data-change="faster"]')?.textContent).toContain('대기')
    expect((host.querySelector('[aria-label="출발역"]') as HTMLSelectElement).value).toBe('r1')
  })

  it('saves, removes and exports named journeys and preserves them when applying assumptions', () => {
    const { onApply } = render(scenario(makeStudy()))
    select('출발 노선', 'r'); select('출발역', 'r1'); select('도착 노선', 'r'); select('도착역', 'r2')
    input('통행 이름', '=우리 동네')
    act(() => button('비교 목록에 추가').click())
    expect(onApply).toHaveBeenCalledOnce()
    const saved = onApply.mock.calls[0][0] as OperationsStudy & { journeys: { id: string; label: string }[] }
    expect(saved.journeys[0].label).toBe('=우리 동네')
    expect(operationsCsv(scenario(saved), saved, null, null)).toContain("'=우리 동네")
    input('배차 간격 (분)', '6')
    expect(host.querySelectorAll('.operations-journey-card')).toHaveLength(0)
    act(() => button('운행 가정 적용').click())
    expect((onApply.mock.calls.at(-1)![0] as typeof saved).journeys).toEqual(saved.journeys)
    act(() => (host.querySelector('[aria-label="=우리 동네 비교 삭제"]') as HTMLButtonElement).click())
    expect((onApply.mock.calls.at(-1)![0] as typeof saved).journeys).toEqual([])
  })

  it('does not save duplicate trip pairs or an incomplete selection', () => {
    const { onApply } = render(scenario(makeStudy()))
    expect(button('비교 목록에 추가').disabled).toBe(true)
    select('출발 노선', 'r'); select('출발역', 'r1'); select('도착 노선', 'r'); select('도착역', 'r2')
    input('통행 이름', '출근')
    act(() => button('비교 목록에 추가').click())
    expect(onApply).toHaveBeenCalledOnce()
    input('통행 이름', '같은 경로')
    act(() => button('비교 목록에 추가').click())
    expect(onApply).toHaveBeenCalledOnce()
    expect(host.textContent).toContain('이미 비교 목록에')
  })

  it('starts without invented operating values and validates before applying', () => {
    const { onApply } = render()
    expect(host.querySelector('[role="dialog"]')?.getAttribute('aria-modal')).toBe('true')
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('')
    expect((host.querySelector('[aria-label="평가일"]') as HTMLInputElement).value).toBe('')
    expect(host.querySelectorAll('[aria-label="분석 노선"] option')).toHaveLength(2)
    act(() => button('운행 가정 적용').click())
    expect(onApply).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('입력')
  })

  it('fills only blank run times unless recalculation is requested and records the assumption', () => {
    const { onApply } = render(scenario(makeStudy()))
    const value = (label: string) => (host.querySelector(`[aria-label="${label}"]`) as HTMLInputElement).value
    input('1구간 역방향 주행 (초)', '')
    act(() => button('빈칸 계산해 채우기').click())
    expect(value('1구간 정방향 주행 (초)')).toBe('120')
    const reverse = value('1구간 역방향 주행 (초)')
    expect(Number(reverse)).toBeGreaterThan(50)
    expect(onApply).not.toHaveBeenCalled()
    act(() => button('모든 구간 다시 계산').click())
    expect(value('1구간 정방향 주행 (초)')).toBe(reverse)
    select('차량 성능', 'light')
    act(() => button('모든 구간 다시 계산').click())
    act(() => button('운행 가정 적용').click())
    const note = onApply.mock.calls[0][0].profiles[0].evidence.note
    expect(note).toContain('평일 첨두 가정')
    expect(note.match(/\[주행시간 추정\]/g)).toHaveLength(1)
    expect(note).toContain('경전철')
  })

  it('does not estimate run times on a changed alignment before review', () => {
    const value = scenario(makeStudy())
    value.routes[0].geometry.coordinates[1] = [127.02, 37]
    render(value)
    expect(button('빈칸 계산해 채우기').disabled).toBe(true)
    expect(button('모든 구간 다시 계산').disabled).toBe(true)
  })

  it('keeps edits for every route and applies minutes as seconds without dropping other profiles', () => {
    const { onApply } = render(scenario(makeStudy()))
    input('배차 간격 (분)', '6')
    select('분석 노선', 's')
    input('차량 정원 (명/편성)', '800')
    select('분석 노선', 'r')
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('6')
    expect(host.textContent).toContain('입력 변경')
    act(() => button('운행 가정 적용').click())
    expect(onApply).toHaveBeenCalledOnce()
    expect(onApply.mock.calls[0][0].profiles.map(p => [p.routeId, p.headwaySeconds, p.capacityPerTrain])).toEqual([['r', 360, 1000], ['s', 300, 800]])
  })

  it('reports component travel times for an explicit OD and freezes a deep baseline snapshot', () => {
    const { onApply } = render(scenario(makeStudy()))
    select('출발 노선', 'r'); select('출발역', 'r1'); select('도착 노선', 'r'); select('도착역', 'r2')
    expect(host.textContent).toContain('차내')
    expect(host.textContent).toContain('11.5')
    expect(host.textContent).toContain('12,000')
    expect(host.textContent).toContain('r 노선 시점 → 종점')
    expect(host.textContent).not.toContain('r 노선 r1 → r2')
    act(() => button('현재안을 기준안으로 고정').click())
    expect(onApply).toHaveBeenCalledOnce()
    const captured = onApply.mock.calls[0][0].snapshots[0]
    expect(captured.label).toBe('기준안')
    expect(captured.dataVersion).toBe('test-2026')
    expect(captured.profiles).toHaveLength(2)
    expect(button('현재안을 기준안으로 고정').disabled).toBe(true)
    input('배차 간격 (분)', '10')
    expect(captured.profiles[0].headwaySeconds).toBe(300)
  })

  it('rejects blank zero-allowed inputs rather than coercing them to zero', () => {
    const { onApply } = render(scenario(makeStudy()))
    input('중간역 정차 (초)', '')
    act(() => button('운행 가정 적용').click())
    expect(onApply).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
  })

  it('requires an explicit stale-pattern review and fresh section times while keeping other route assumptions', () => {
    const value = scenario(makeStudy())
    value.routes[0].geometry.coordinates[1][0] += .01
    value.routes[0].stations[1].coordinate[0] += .01
    const { onApply } = render(value)
    expect(host.textContent).toContain('선형·정차 패턴이 바뀌어')
    act(() => button('현재 노선으로 재검토').click())
    expect((host.querySelector('[aria-label="1구간 정방향 주행 (초)"]') as HTMLInputElement).value).toBe('')
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('5')
    act(() => button('운행 가정 적용').click())
    expect(onApply).not.toHaveBeenCalled()
  })

  it('withholds a frozen comparison when its baseline version differs', () => {
    const study = makeStudy()
    study.snapshots.push({ label: '기준안', capturedAt: '2026-10-17T00:00:00.000Z', dataVersion: 'old-2025', profiles: structuredClone(study.profiles), routeNames: { r: 'r 노선', s: 's 노선' } })
    render(scenario(study))
    expect(host.textContent).toContain('기준망 자료 버전이 달라 비교할 수 없습니다.')
    expect(host.querySelector('.operations-result')?.querySelectorAll('dl')).toHaveLength(0)
    expect(host.querySelectorAll('.operations-result')[1].querySelectorAll('dl')).toHaveLength(2)
  })

  it('preserves dirty edits across parent rerenders and restores only applied data after reopening', () => {
    const value = scenario(makeStudy())
    const { onApply, onClose } = render(value)
    input('배차 간격 (분)', '7.5')
    act(() => root.render(<OperationsDialog scenario={{ ...value, updatedAt: '2026-10-18T00:01:00.000Z' }} onApply={onApply} onClose={onClose}/>))
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('7.5')
    expect(host.querySelectorAll('.operations-result')).toHaveLength(0)
    expect(button('비교 CSV 저장').disabled).toBe(true)
    act(() => root.render(null))
    act(() => root.render(<OperationsDialog scenario={value} onApply={onApply} onClose={onClose}/>))
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('5')
    expect(host.querySelectorAll('.operations-result')).toHaveLength(1)
  })

  it('keeps baseline, alternative A and current B in order after explicitly deleting and recapturing baseline', () => {
    const study = makeStudy()
    study.snapshots = ['기준안', '대안 A'].map(label => ({ label, capturedAt: '2026-10-17T00:00:00.000Z', dataVersion: 'test-2026', profiles: structuredClone(study.profiles), routeNames: { r: 'r 노선', s: 's 노선' } }))
    const { onApply } = render(scenario(study))
    act(() => (host.querySelector('[aria-label="기준안 삭제"]') as HTMLButtonElement).click())
    expect(onApply).toHaveBeenCalledOnce()
    expect(onApply.mock.calls[0][0].snapshots.map(s => s.label)).toEqual(['대안 A'])
    expect(button('현재안을 기준안으로 고정').disabled).toBe(false)
    expect(button('현재안을 대안 A로 고정').disabled).toBe(true)
    act(() => button('현재안을 기준안으로 고정').click())
    expect(onApply).toHaveBeenCalledTimes(2)
    expect([...host.querySelectorAll('.operations-result > h4')].map(h => h.textContent)).toEqual(['기준안', '대안 A', '현재안 B'])
  })

  it('reports CSV creation failures in the dialog without losing applied assumptions', () => {
    const createUrl = vi.fn(() => { throw Error('파일을 만들 공간이 부족합니다.') })
    const previous = Object.getOwnPropertyDescriptor(URL, 'createObjectURL')
    Object.defineProperty(URL, 'createObjectURL', { value: createUrl, configurable: true })
    try {
      render(scenario(makeStudy()))
      act(() => button('비교 CSV 저장').click())
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('파일을 만들 공간이 부족합니다.')
      expect(host.querySelectorAll('.operations-result')).toHaveLength(1)
    } finally {
      if (previous) Object.defineProperty(URL, 'createObjectURL', previous)
      else Reflect.deleteProperty(URL, 'createObjectURL')
    }
  })

  it('releases a created CSV URL even when the browser download request fails', () => {
    vi.useFakeTimers()
    const previousCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), previousRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL')
    const release = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: () => 'blob:operations-audit', configurable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: release, configurable: true })
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => { throw Error('다운로드를 시작하지 못했습니다.') })
    try {
      render(scenario(makeStudy()))
      act(() => button('비교 CSV 저장').click())
      expect(host.querySelector('[role="alert"]')?.textContent).toContain('다운로드를 시작하지 못했습니다.')
      act(() => vi.advanceTimersByTime(1000))
      expect(release).toHaveBeenCalledWith('blob:operations-audit')
    } finally {
      click.mockRestore(); vi.useRealTimers()
      if (previousCreate) Object.defineProperty(URL, 'createObjectURL', previousCreate); else Reflect.deleteProperty(URL, 'createObjectURL')
      if (previousRevoke) Object.defineProperty(URL, 'revokeObjectURL', previousRevoke); else Reflect.deleteProperty(URL, 'revokeObjectURL')
    }
  })

  it('traps focus, closes on Escape, and restores the opener focus', () => {
    const opener = document.createElement('button'); document.body.append(opener); opener.focus()
    const { onClose } = render()
    const modal = host.querySelector('[role="dialog"]')!
    const controls = [...modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    controls.at(-1)!.focus()
    act(() => { controls.at(-1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })) })
    expect(document.activeElement).toBe(modal.querySelector('button'))
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(onClose).toHaveBeenCalledOnce()
    act(() => root.render(null))
    expect(document.activeElement).toBe(opener)
    opener.remove()
  })

  it('adds an empty express draft, preserves local edits and applies an explicit deletion once', () => {
    const { onApply } = render(scenario(makeStudy()))
    input('배차 간격 (분)', '6')
    act(() => button('급행 추가').click())
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('')
    expect((host.querySelector('[aria-label="1구간 정방향 주행 (초)"]') as HTMLInputElement).value).toBe('')
    expect((host.querySelector('[aria-label="노선 근거"]') as HTMLInputElement).value).toBe('')
    const expressKey = (host.querySelector('[aria-label="운행계통"]') as HTMLSelectElement).value
    select('운행계통', JSON.stringify(['r', null]))
    expect((host.querySelector('[aria-label="배차 간격 (분)"]') as HTMLInputElement).value).toBe('6')
    select('운행계통', expressKey)
    act(() => button('운행 가정 적용').click())
    expect(onApply).not.toHaveBeenCalled()
    expect(host.querySelector('[role="alert"]')).not.toBeNull()
    act(() => button('계통 삭제').click())
    act(() => button('운행 가정 적용').click())
    expect(onApply).toHaveBeenCalledOnce()
    expect(onApply.mock.calls[0][0].profiles.map(p => [p.routeId, p.headwaySeconds])).toEqual([['r', 360], ['s', 300]])
  })

  it('edits an express stopping pattern without deleting its physical running section or changing another service', () => {
    const value = scenario(makeStudy()), r = value.routes[0], p = value.operationalStudy!.profiles[0]
    r.stations.splice(1, 0, { id: 'middle', name: '중간역', coordinate: [127.005, 37], along: { segment: 0, t: .5 } })
    p.basis.stations = r.stations.map(({ id, name, coordinate }) => ({ id, name, coordinate: structuredClone(coordinate) }))
    p.segments = [{ fromStationId: 'r1', toStationId: 'middle', forwardSeconds: 60, reverseSeconds: 90 }, { fromStationId: 'middle', toStationId: 'r2', forwardSeconds: 60, reverseSeconds: 90 }]
    const express = Object.assign(structuredClone(p), { serviceId: 'rapid', serviceName: '도심급행', serviceKind: 'express' as const, stopStationIds: ['r1', 'r2'] })
    value.operationalStudy!.profiles.push(express)
    const { onApply } = render(value)
    select('운행계통', JSON.stringify(['r', 'rapid']))
    expect((host.querySelector('[aria-label="중간역 정차"]') as HTMLInputElement).checked).toBe(false)
    expect((host.querySelector('[aria-label="시점 정차"]') as HTMLInputElement).disabled).toBe(true)
    expect((host.querySelector('[aria-label="종점 정차"]') as HTMLInputElement).disabled).toBe(true)
    act(() => (host.querySelector('[aria-label="중간역 정차"]') as HTMLInputElement).click())
    input('계통 이름', '검토급행')
    select('분석 노선', 's'); select('분석 노선', 'r'); select('운행계통', JSON.stringify(['r', 'rapid']))
    expect((host.querySelector('[aria-label="계통 이름"]') as HTMLInputElement).value).toBe('검토급행')
    expect((host.querySelector('[aria-label="중간역 정차"]') as HTMLInputElement).checked).toBe(true)
    act(() => button('운행 가정 적용').click())
    expect(onApply).toHaveBeenCalledOnce()
    const profiles = onApply.mock.calls[0][0].profiles
    expect(profiles).toHaveLength(3)
    expect(profiles.find(p => (p as { serviceId?: string }).serviceId === 'rapid')).toMatchObject({ serviceName: '검토급행', stopStationIds: ['r1', 'middle', 'r2'], segments: p.segments })
    expect(profiles.find(p => p.routeId === 'r' && !(p as { serviceId?: string }).serviceId)).not.toHaveProperty('serviceId')
  })
})

it('identifies every service and its stopping pattern in spreadsheet-safe CSV output', () => {
  const study = makeStudy()
  study.profiles.push(Object.assign(structuredClone(study.profiles[0]), { serviceId: 'rapid', serviceName: '=급행', serviceKind: 'express', stopStationIds: ['r1', 'r2'] }))
  const csv = operationsCsv(scenario(study), study, { routeId: 'r', stationId: 'r1' }, { routeId: 'r', stationId: 'r2' })
  expect(csv).toContain('계통')
  expect(csv).toContain('rapid')
  expect(csv).toContain("'=급행")
  expect(csv).toContain('정차역')
})

it('exports reproducible CSV with methodology and spreadsheet-safe user text', () => {
  const value = scenario(makeStudy()); value.routes[0].name = '=HYPERLINK("https://example.com")'
  value.operationalStudy!.conditions.evidence.sourceName = '+위험 입력'
  const csv = operationsCsv(value, value.operationalStudy!, { routeId: 'r', stationId: 'r1' }, { routeId: 'r', stationId: 'r2' })
  expect(csv).toContain('배차 간격의 절반')
  expect(csv).toContain('test-2026')
  expect(csv).toContain("'+위험 입력")
  expect(csv).toContain("'=HYPERLINK")
  expect(csv).toContain('2026-10-18')
  expect(csv).toContain('차내')
})

it('keeps current profile evidence independent of a snapshot sharing the current display label', () => {
  const study = makeStudy()
  study.snapshots.push({ label: '현재안 B', capturedAt: '2026-10-17T00:00:00.000Z', dataVersion: 'test-2026', profiles: structuredClone(study.profiles), routeNames: { r: '과거 노선', s: '과거 두번째 노선' } })
  study.snapshots[0].profiles[0].headwaySeconds = 600
  study.snapshots[0].profiles[0].evidence.sourceName = '과거 운행 근거'
  const csv = operationsCsv(scenario(study), study, null, null)
  const current = csv.slice(csv.lastIndexOf('"대안","현재안 B"'))
  expect(current).toContain('사용자 운행 검토안')
  expect(current).not.toContain('과거 운행 근거')
  expect(current).toContain('"배차/정차/시점 회차/종점 회차 (초)","r","300"')
})

it('exports baseline, alternative A and current B in role order even when captured in another order', () => {
  const study = makeStudy()
  study.snapshots = ['대안 A', '기준안'].map(label => ({ label, capturedAt: '2026-10-17T00:00:00.000Z', dataVersion: 'test-2026', profiles: structuredClone(study.profiles), routeNames: { r: 'r 노선', s: 's 노선' } }))
  const csv = operationsCsv(scenario(study), study, null, null)
  expect(csv.split('\r\n').filter(line => line.startsWith('"대안",')).map(line => line.split(',')[1])).toEqual(['"기준안"', '"대안 A"', '"현재안 B"'])
})

it('retains imported custom snapshot labels after known roles and before current B', () => {
  const study = makeStudy()
  study.snapshots = ['사용자 검토안 C', '대안 A'].map(label => ({ label, capturedAt: '2026-10-17T00:00:00.000Z', dataVersion: 'test-2026', profiles: structuredClone(study.profiles), routeNames: { r: 'r 노선', s: 's 노선' } }))
  const before = JSON.stringify(study.snapshots)
  const csv = operationsCsv(scenario(study), study, null, null)
  expect(csv.split('\r\n').filter(line => line.startsWith('"대안",')).map(line => line.split(',')[1])).toEqual(['"대안 A"', '"사용자 검토안 C"', '"현재안 B"'])
  expect(JSON.stringify(study.snapshots)).toBe(before)
})
