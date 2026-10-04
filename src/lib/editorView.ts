import type { StyleSpecification } from 'maplibre-gl'

export type StationNameMode = 'all' | 'selected' | 'hidden'
export const stationNameVisible = (mode: StationNameMode, index: number, selectedIndex: number | null) => mode === 'all' || (mode === 'selected' && index === selectedIndex)

/** 역명 숨김에서는 배경 지도의 글자도 숨긴다. 아이콘과 저작권은 유지한다. */
export function textFreeStyle(style: StyleSpecification): StyleSpecification {
  return { ...style, layers: style.layers.map(layer => layer.type === 'symbol' ? { ...layer, layout: { ...layer.layout, 'text-field': '' } } : layer) }
}
