import { describe, expect, it } from 'vitest'
import { opensExpressExampleOnStart, opensSavedOnStart, SITE_PATHS } from './site'

describe('site paths (#63)', () => {
  it('serves the landing at the base, the editor at /editor and sources at /data-sources', () => {
    const base = import.meta.env.BASE_URL
    expect(SITE_PATHS).toEqual({ home: base, editor: `${base}editor`, expressExample: `${base}editor?example=express`, savedWork: `${base}editor?open=saved`, sources: `${base}data-sources` })
  })
  it('opens the saved-work list only for ?open=saved', () => {
    expect(opensSavedOnStart('?open=saved')).toBe(true)
    expect(opensSavedOnStart('?x=1&open=saved')).toBe(true)
    expect(opensSavedOnStart('')).toBe(false)
    expect(opensSavedOnStart('?open=other')).toBe(false)
  })
  it('starts the express example only for its explicit entry and gives saved work precedence', () => {
    expect(opensExpressExampleOnStart('?example=express')).toBe(true)
    expect(opensExpressExampleOnStart('?keep=1&example=express')).toBe(true)
    for (const search of ['', '?example=other', '?open=saved&example=express']) expect(opensExpressExampleOnStart(search)).toBe(false)
  })
})
