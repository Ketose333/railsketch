import { expect, it } from 'vitest'
import { contrastTextColor } from './colorContrast'

it('chooses readable black or white digits for route color fills', () => {
  expect(contrastTextColor('#ffffff')).toBe('#000000')
  expect(contrastTextColor('#FFFFFF')).toBe('#000000')
  expect(contrastTextColor('#000000')).toBe('#ffffff')
  expect(contrastTextColor('#12151c')).toBe('#ffffff')
  expect(contrastTextColor('#0054A6')).toBe('#ffffff')
  expect(contrastTextColor('#ffff00')).toBe('#000000')
  expect(contrastTextColor('#00ff00')).toBe('#000000')
  expect(contrastTextColor('#ff0000')).toBe('#000000')
})
