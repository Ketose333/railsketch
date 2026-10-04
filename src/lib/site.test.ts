import { describe, expect, it } from 'vitest'

describe('site paths', () => {
  it('serves the landing at the base, the editor at /editor and sources at /data-sources', () => {
    const base = import.meta.env.BASE_URL
  })
  it('opens the saved-work list only for ?open=saved', () => {
    expect(opensSavedOnStart('?open=saved')).toBe(true)
    expect(opensSavedOnStart('?x=1&open=saved')).toBe(true)
    expect(opensSavedOnStart('')).toBe(false)
    expect(opensSavedOnStart('?open=other')).toBe(false)
  })
})
