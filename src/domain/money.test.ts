import { describe, expect, it } from 'vitest'
import { allocate, formatAud, parseMoney } from './money'

describe('parseMoney', () => {
  it.each([
    ['$100', 10000],
    ['$1,240', 124000],
    ['30$', 3000],
    ['$32.00', 3200],
    ['1750', 175000],
    [' $ 9.5 ', 950],
    ['$1.005', 101],
  ])('parses %s', (input, cents) => expect(parseMoney(input)).toBe(cents))
  it.each(['', 'abc', '$', '1.2.3', null, undefined])('rejects %s', (input) =>
    expect(parseMoney(input as string)).toBeNull(),
  )
  it('formats AUD', () => expect(formatAud(124000)).toBe('$1,240.00'))
})

describe('allocate', () => {
  it('always adds up exactly', () => {
    for (const total of [0, 1, 99, 1000, 12345]) expect(allocate(total, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(total)
    expect(allocate(100, [1, 2])).toEqual([33, 67])
  })
  it('handles zero weights', () => expect(allocate(50, [0, 0])).toEqual([0, 0]))
})
