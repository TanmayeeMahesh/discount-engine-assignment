/**
 * money.js
 *
 * All money inside the engine is an integer number of paise (1 rupee = 100 paise).
 * Integers avoid floating-point drift: in plain JS, Rs.45 at 30% off comes out as
 * 31.4999… and rounds to 31, while the true value 31.50 rounds to 32.
 *
 * Public data shapes (CartItem, DiscountRule, results) stay in rupees so the
 * adapters and UI don't change; conversion happens at the engine boundary.
 */

/** Rupees (number, at most 2 decimals) -> integer paise. */
export function toPaise(rupees) {
  return Math.round(rupees * 100)
}

/** Integer paise -> rupees (number). */
export function toRupees(paise) {
  return paise / 100
}

/**
 * Exact (a * b / d) for non-negative integers, rounded half-up to an integer.
 * Used for percentages: discount = price * basisPoints / 10000.
 */
export function mulDivRoundHalfUp(a, b, d) {
  const n = a * b
  const q = Math.floor(n / d)
  const r = n - q * d
  return r * 2 >= d ? q + 1 : q
}

/** Round paise to the nearest whole rupee (50 paise and above rounds up). */
export function roundToRupee(paise) {
  return Math.floor((paise + 50) / 100) * 100
}

/**
 * Parses an amount typed by a person or found in a file:
 *   1299 · "1299" · "1,299" · "1,00,000" · "Rs.1,299.50" · "₹ 449.5" · "15%"
 * Returns { ok: true, value } with value in rupees (number, <= 2 decimals),
 * or { ok: false, error }.
 *
 * Strict on purpose: parseFloat("12abc") returns 12, which would silently
 * accept garbage. Anything that isn't cleanly a number is rejected.
 */
export function parseAmount(input) {
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return { ok: false, error: 'is not a number' }
    if (Math.abs(input * 100 - Math.round(input * 100)) > 1e-6) {
      return { ok: false, error: 'has more than 2 decimal places' }
    }
    return { ok: true, value: input }
  }
  if (typeof input !== 'string') return { ok: false, error: 'is missing' }

  const cleaned = input.trim().replace(/^(rs\.?|inr|₹)\s*/i, '').replace(/\s*%$/, '')
  if (cleaned === '') return { ok: false, error: 'is missing' }
  const match = cleaned.match(/^(-)?(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d+))?$/)
  if (!match) return { ok: false, error: `"${input}" is not a valid number` }
  if (match[3] && match[3].length > 2) return { ok: false, error: `"${input}" has more than 2 decimal places` }

  const whole = Number(match[2].replace(/,/g, ''))
  const frac = match[3] ? Number(match[3].padEnd(2, '0')) : 0
  const value = (whole * 100 + frac) / 100
  return { ok: true, value: match[1] ? -value : value }
}

/** Customer-facing rupee string: Rs.1,299 or Rs.1,299.50 (paise shown only when present). */
export function formatRupees(paise) {
  const rupees = paise / 100
  const hasPaise = paise % 100 !== 0
  return 'Rs.' + rupees.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  })
}
