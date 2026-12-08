import { describe, it, expect } from 'vitest'
import { parseAmount, formatRupees, roundToRupee, mulDivRoundHalfUp } from '../money.js'

describe('parseAmount', () => {
  it.each([
    [1299, 1299],
    ['1299', 1299],
    ['1,299', 1299],
    ['1,00,000', 100000],
    ['Rs.1,299.50', 1299.5],
    ['Rs 449.5', 449.5],
    ['₹2,499', 2499],
    ['15%', 15],
    ['0.29', 0.29],
  ])('%j → %d', (input, expected) => {
    expect(parseAmount(input)).toEqual({ ok: true, value: expected })
  })

  it.each(['', '12abc', 'abc', '1.999', 'Rs.', '1..2', null, NaN])('%j is rejected', (input) => {
    expect(parseAmount(input).ok).toBe(false)
  })
})

describe('rounding helpers', () => {
  it('rounds half up to the rupee', () => {
    expect(roundToRupee(38165)).toBe(38200)
    expect(roundToRupee(110415)).toBe(110400)
    expect(roundToRupee(3150)).toBe(3200)
  })

  it('computes percentages exactly', () => {
    expect(mulDivRoundHalfUp(4500, 3000, 10000)).toBe(1350) // 30% of Rs.45 = Rs.13.50
    expect(mulDivRoundHalfUp(44950, 1500, 10000)).toBe(6743) // 15% of Rs.449.50 = Rs.67.425 → 67.43
  })
})

describe('formatRupees', () => {
  it('shows paise only when present, with Indian digit grouping', () => {
    expect(formatRupees(129900)).toBe('Rs.1,299')
    expect(formatRupees(44950)).toBe('Rs.449.50')
    expect(formatRupees(10000000)).toBe('Rs.1,00,000')
  })
})
