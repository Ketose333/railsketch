import { expect, it } from 'vitest'
import { stationNameVisible, textFreeStyle } from './editorView'
import type { StyleSpecification } from 'maplibre-gl'

it('전체·선택·숨김은 선택이 없는 상태까지 구분한다', () => {
  expect([0, 1, 2].filter(index => stationNameVisible('all', index, null))).toEqual([0, 1, 2])
  expect([0, 1, 2].filter(index => stationNameVisible('selected', index, 1))).toEqual([1])
  expect(stationNameVisible('selected', 0, null)).toBe(false)
  expect(stationNameVisible('hidden', 1, 1)).toBe(false)
})
it('글자만 제거하고 배경 아이콘·선·원본 스타일은 유지한다', () => {
  const style: StyleSpecification = { version: 8, sources: {}, layers: [{ id: 'text', type: 'symbol', source: 'x', layout: { 'text-field': '{name}', 'icon-image': 'station' } }, { id: 'track', type: 'line', source: 'x' }] }
  const hidden = textFreeStyle(style)
  expect(hidden.layers[0]).toMatchObject({ layout: { 'text-field': '', 'icon-image': 'station' } })
  expect(hidden.layers[1]).toEqual(style.layers[1])
  expect(style.layers[0]).toMatchObject({ layout: { 'text-field': '{name}' } })
})
