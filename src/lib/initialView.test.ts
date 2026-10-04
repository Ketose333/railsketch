import { describe, expect, it } from 'vitest'
import { initialView, SEOUL_CENTER, WIDE_AREA_ZOOM } from './initialView'

describe('initialView', () => {
  it('fits a small coverage area as is', () => {
    const bbox: [number, number, number, number] = [126.95, 37.53, 127.0, 37.58]
    expect(initialView(bbox)).toEqual({ kind: 'bounds', bounds: bbox })
  })
  it('centres on Seoul at a readable zoom when the coverage is metropolitan-wide', () => {
    expect(initialView([126.3, 36.7, 127.8, 38.1])).toEqual({ kind: 'center', center: SEOUL_CENTER, zoom: WIDE_AREA_ZOOM })
  })
  it('falls back to the coverage centre when Seoul lies outside a wide area', () => {
    const view = initialView([128, 35, 129.5, 36.5])
    expect(view).toEqual({ kind: 'center', center: [128.75, 35.75], zoom: WIDE_AREA_ZOOM })
  })
})
