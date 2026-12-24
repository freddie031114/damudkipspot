import { describe, expect, it } from 'vitest'
import { allocate, money, parseMoney, signed } from './money'

describe('parseMoney', () => {
  it.each([
    ['$100', 10000],
    ['$1,240', 124000],
    ['30$', 3000],
    ['$32.00', 3200],
    ['1750', 175000],
    [' $ 9.5 ', 950],
    ['$1.005', 101],
    ['.5', 50],
    ['12.', 1200],
    ['-18', -1800],
    ['−18', -1800],
  ])('parses %s', (input, cents) => expect(parseMoney(input)).toBe(cents))
  it.each(['', 'abc', '$', '.', '-', '1.2.3', null, undefined])('rejects %s', (input) =>
    expect(parseMoney(input as string)).toBeNull(),
  )
  it('shows cents only when there are some, and a real minus sign', () => {
    expect([4500, 8750, 124000, 50, 0, -6600].map(money)).toEqual(['$45', '$87.50', '$1,240', '$0.50', '$0', '−$66'])
    expect([4500, 0, -1800].map(signed)).toEqual(['+$45', '$0', '−$18'])
  })
})

describe('allocate', () => {
  it('always adds up exactly', () => {
    for (const total of [0, 1, 99, 1000, 12345]) expect(allocate(total, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(total)
    expect(allocate(100, [1, 2])).toEqual([33, 67])
  })
  it('splits money paid out the same way as money taken in', () => {
    expect(allocate(-100, [1, 2])).toEqual([-33, -67])
    expect(allocate(-5, [1, 0])).toEqual([-5, 0])
  })
  it('handles zero weights', () => expect(allocate(50, [0, 0])).toEqual([0, 0]))
})
