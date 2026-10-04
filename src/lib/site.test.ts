import { describe, expect, it } from 'vitest'
import { opensSavedOnStart, SITE_PATHS } from './site'

describe('site paths (#63)', () => {
  it('serves the landing at the base, the editor at /editor and sources at /data-sources', () => {
    const base = import.meta.env.BASE_URL
    expect(SITE_PATHS).toEqual({ home: base, editor: `${base}editor`, savedWork: `${base}editor?open=saved`, sources: `${base}data-sources` })
  })
  it('opens the saved-work list only for ?open=saved', () => {
    expect(opensSavedOnStart('?open=saved')).toBe(true)
    expect(opensSavedOnStart('?x=1&open=saved')).toBe(true)
    expect(opensSavedOnStart('')).toBe(false)
    expect(opensSavedOnStart('?open=other')).toBe(false)
  })
})
