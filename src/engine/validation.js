/**
 * validation.js
 *
 * One validator per data shape, shared by every input path (CSV, PDF, JSON,
 * natural-language rules). An adapter's only job is to turn its source into a
 * plain "raw" object; these functions decide whether it is a valid
 * DiscountRule or CartItem. The engine therefore never needs to know where
 * an input came from.
 *
 * Each validator returns { ok: true, value } or { ok: false, errors: string[] }
 * and reports every problem it finds, not just the first.
 */

import { parseAmount } from './money.js'

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '')
const text = (v) => (isBlank(v) ? '' : String(v).trim())

const TRUE_WORDS = ['true', 'yes', 'y', '1']
const FALSE_WORDS = ['false', 'no', 'n', '0']

function parseBoolean(v) {
  if (typeof v === 'boolean') return { ok: true, value: v }
  const s = text(v).toLowerCase()
  if (TRUE_WORDS.includes(s)) return { ok: true, value: true }
  if (FALSE_WORDS.includes(s)) return { ok: true, value: false }
  return { ok: false }
}

/**
 * raw: { ruleId, scope, appliesTo, type, value, stackable, minCartValue }
 * Values may be strings (CSV) or typed (JSON / LLM output).
 */
export function validateRule(raw) {
  const errors = []

  const ruleId = text(raw.ruleId)
  if (!ruleId) errors.push('rule_id is missing')

  const scope = text(raw.scope).toLowerCase()
  if (!scope) errors.push('scope is missing')
  else if (!['brand', 'platform', 'cart'].includes(scope)) {
    errors.push(`scope must be "brand", "platform" or "cart", got "${raw.scope}"`)
  }

  const type = text(raw.type).toLowerCase()
  if (!type) errors.push('type is missing')
  else if (!['percentage', 'flat'].includes(type)) {
    errors.push(`type must be "percentage" or "flat", got "${raw.type}"`)
  }

  let value = null
  if (isBlank(raw.value)) errors.push('value is missing')
  else {
    const parsed = parseAmount(raw.value)
    if (!parsed.ok) errors.push(`value ${parsed.error}`)
    else if (parsed.value <= 0) errors.push(`value must be greater than 0, got ${parsed.value}`)
    else if (type === 'percentage' && parsed.value > 100) errors.push(`a percentage can't be more than 100, got ${parsed.value}`)
    else value = parsed.value
  }

  let stackable = null
  if (isBlank(raw.stackable)) errors.push('stackable is missing')
  else {
    const parsed = parseBoolean(raw.stackable)
    if (!parsed.ok) errors.push(`stackable must be true or false, got "${raw.stackable}"`)
    else stackable = parsed.value
  }

  const appliesTo = text(raw.appliesTo)
  if ((scope === 'brand' || scope === 'platform') && !appliesTo) {
    errors.push(`applies_to is required for a ${scope} rule`)
  }

  let minCartValue = null
  if (scope === 'cart') {
    if (isBlank(raw.minCartValue)) errors.push('min_cart_value is required for a cart rule')
    else {
      const parsed = parseAmount(raw.minCartValue)
      if (!parsed.ok) errors.push(`min_cart_value ${parsed.error}`)
      else if (parsed.value <= 0) errors.push(`min_cart_value must be greater than 0, got ${parsed.value}`)
      else minCartValue = parsed.value
    }
  } else if ((scope === 'brand' || scope === 'platform') && !isBlank(raw.minCartValue)) {
    errors.push('min_cart_value only applies to cart rules')
  }

  if (errors.length > 0) return { ok: false, errors }

  const rule = { ruleId, scope, appliesTo: scope === 'cart' ? '' : appliesTo, type, value, stackable }
  if (scope === 'cart') rule.minCartValue = minCartValue
  return { ok: true, value: rule }
}

/** raw: { itemId, product, brand, platform, basePrice } */
export function validateCartRow(raw) {
  const errors = []
  const missing = ['itemId', 'product', 'brand', 'platform'].filter((k) => isBlank(raw[k]))
  const labels = { itemId: 'item_id', product: 'product', brand: 'brand', platform: 'platform' }
  if (missing.length > 0) errors.push(`missing ${missing.map((k) => labels[k]).join(', ')}`)

  let basePrice = null
  if (isBlank(raw.basePrice)) errors.push('base_price is missing')
  else {
    const parsed = parseAmount(raw.basePrice)
    if (!parsed.ok) errors.push(`base_price ${parsed.error}`)
    else if (parsed.value <= 0) errors.push(`base_price must be greater than 0, got ${parsed.value}`)
    else basePrice = parsed.value
  }

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    value: {
      itemId: text(raw.itemId),
      product: text(raw.product),
      brand: text(raw.brand),
      platform: text(raw.platform),
      basePrice, // rupees; paise kept exactly as given
    },
  }
}
