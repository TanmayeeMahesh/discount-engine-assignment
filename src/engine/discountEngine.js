/**
 * discountEngine.js
 *
 * Pure discount calculation logic. No UI, no side effects.
 * All functions take plain objects and return plain objects.
 * Inputs and outputs are in rupees; all arithmetic happens in integer paise (see money.js).
 *
 * Data shapes:
 *
 * DiscountRule {
 *   ruleId:       string       — e.g. "RULE-01"
 *   scope:        "brand" | "platform" | "cart"
 *   appliesTo:    string       — e.g. "Natura Casa", "Amazon India"; "" for cart rules
 *   type:         "percentage" | "flat"
 *   value:        number       — percentage (15 = 15%) or flat amount in rupees
 *   stackable:    boolean
 *   minCartValue: number       — cart rules only, rupees
 * }
 *
 * CartItem {
 *   itemId, product, brand, platform: string
 *   basePrice:    number       — rupees, paise allowed
 * }
 *
 * DiscountResult (one per item) {
 *   itemId, product, brand, platform
 *   basePrice:     number      — rupees
 *   finalPrice:    number      — rupees; a whole rupee whenever an offer changed the price
 *   totalDiscount: number      — rupees, basePrice - finalPrice
 *   appliedRules:  string[]    — rule IDs, in the order they were applied
 *   skippedRules:  string[]    — matching rules that were not applied
 *   appliedOffers: { ruleId, label, amount }[]
 *   skippedOffers: { ruleId, label, reason }[]
 *   reasoning:     string      — customer-readable explanation
 * }
 *
 * CartSummary (see applyCartRules) {
 *   subtotal, cartDiscount, finalTotal: number   — rupees
 *   cartOffers:    { ruleId, label, amount }[]
 *   nextCartOffer: { ruleId, label, minCartValue, shortBy } | null
 *   cartRulesNotMet: string[]
 * }
 *
 * Policies (see DECISIONS.md for the reasoning):
 *   - Non-stackable rules compete; the largest rupee saving wins. Ties go to the earlier rule.
 *   - Stackable rules apply on top of the winner: percentages first, then flat amounts.
 *   - A discount never exceeds the price it applies to: applied = min(calculated, remaining).
 *   - An item price an offer changed is rounded to the nearest rupee (50 paise up),
 *     never above its base price. Prices no offer touched are left exactly as given.
 *   - Cart rules are checked against the sum of the item prices the customer sees.
 */

import { toPaise, toRupees, mulDivRoundHalfUp, roundToRupee, formatRupees } from './money.js'

/**
 * Comparison key for brand / platform names: case, punctuation and spacing are ignored,
 * so "NATURA-CASA", "natura  casa" and "Natura Casa" all match. Deliberately exact
 * beyond that: pricing must be predictable, so no fuzzy matching happens here.
 */
export function nameKey(s) {
  return String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
}

/**
 * Returns true if the rule applies to this cart item.
 * Cart rules never match an individual item; they are handled by applyCartRules.
 */
export function ruleMatchesItem(item, rule) {
  if (rule.scope === 'brand') return nameKey(item.brand) === nameKey(rule.appliesTo)
  if (rule.scope === 'platform') return nameKey(item.platform) === nameKey(rule.appliesTo)
  return false
}

/** Discount a rule gives on a price, in paise: { calculated, applied } where applied is capped. */
function discountOn(pricePaise, rule) {
  let calculated = 0
  if (rule.type === 'percentage') {
    calculated = mulDivRoundHalfUp(pricePaise, Math.round(rule.value * 100), 10000)
  } else if (rule.type === 'flat') {
    calculated = toPaise(rule.value)
  }
  return { calculated, applied: Math.min(calculated, pricePaise) }
}

/**
 * Calculates the rupee discount a rule gives on a given price, capped at that price.
 * Uses the provided price, not the original base price — important for stacking.
 */
export function calculateDiscountAmount(price, rule) {
  return toRupees(discountOn(toPaise(price), rule).applied)
}

/** Percentages before flat amounts; original order kept within each group. */
function stackingOrder(stackable) {
  return [
    ...stackable.filter((r) => r.type === 'percentage'),
    ...stackable.filter((r) => r.type !== 'percentage'),
  ]
}

function describeAmount(rule) {
  return rule.type === 'percentage' ? `${rule.value}% off` : `${formatRupees(toPaise(rule.value))} off`
}

/** "Amazon India offer: 15% off" — named after the item's own brand/platform text. */
function itemOfferLabel(rule, item, capped) {
  const owner = rule.scope === 'brand' ? item.brand : item.platform
  return `${owner} offer: ${describeAmount(rule)}${capped ? ' (limited to the item price)' : ''}`
}

function cartOfferLabel(rule) {
  return `Cart offer: ${describeAmount(rule)}`
}

/**
 * Picks the best non-stackable rule, then applies stackable rules on top.
 * Shared by item-level and cart-level pricing so both follow the same policy.
 * Returns { applied: [{ rule, calculated, amount }], skipped: [{ rule, reason }], pricePaise }.
 */
function resolveRules(startPaise, rules) {
  const applied = []
  const skipped = []
  let price = startPaise

  const nonStackable = rules.filter((r) => !r.stackable)
  let winner = null
  let winnerDiscount = null
  for (const rule of nonStackable) {
    const d = discountOn(startPaise, rule)
    if (winner === null || d.applied > winnerDiscount.applied) {
      winner = rule
      winnerDiscount = d
    }
  }
  if (winner) {
    price -= winnerDiscount.applied
    applied.push({ rule: winner, calculated: winnerDiscount.calculated, amount: winnerDiscount.applied })
    for (const rule of nonStackable) {
      if (rule !== winner) skipped.push({ rule, reason: 'a better offer was applied' })
    }
  }

  for (const rule of stackingOrder(rules.filter((r) => r.stackable))) {
    if (price === 0) {
      skipped.push({ rule, reason: 'nothing left to discount' })
      continue
    }
    const d = discountOn(price, rule)
    price -= d.applied
    applied.push({ rule, calculated: d.calculated, amount: d.applied })
  }

  return { applied, skipped, pricePaise: price }
}

/** Rounds a discounted amount to the rupee, but never above where it started. */
function settle(exactPaise, startPaise, anyApplied) {
  if (!anyApplied) return startPaise
  return Math.min(roundToRupee(exactPaise), startPaise)
}

/**
 * Applies the active discount rules to a single cart item.
 * Returns a DiscountResult.
 */
export function applyDiscounts(item, rules) {
  const basePaise = toPaise(item.basePrice)
  const matching = rules.filter((r) => ruleMatchesItem(item, r))
  const { applied, skipped, pricePaise } = resolveRules(basePaise, matching)
  const finalPaise = settle(pricePaise, basePaise, applied.length > 0)

  const appliedOffers = applied.map(({ rule, calculated, amount }) => ({
    ruleId: rule.ruleId,
    label: itemOfferLabel(rule, item, amount < calculated),
    amount: toRupees(amount),
  }))
  const skippedOffers = skipped.map(({ rule, reason }) => ({
    ruleId: rule.ruleId,
    label: itemOfferLabel(rule, item, false),
    reason,
  }))

  return {
    itemId: item.itemId,
    product: item.product,
    brand: item.brand,
    platform: item.platform,
    basePrice: item.basePrice,
    finalPrice: toRupees(finalPaise),
    totalDiscount: toRupees(basePaise - finalPaise),
    appliedRules: appliedOffers.map((o) => o.ruleId),
    skippedRules: skippedOffers.map((o) => o.ruleId),
    appliedOffers,
    skippedOffers,
    reasoning: appliedOffers.length > 0 ? appliedOffers.map((o) => o.label).join(' + ') : 'No offers available',
  }
}

/**
 * Runs applyDiscounts across every item in the cart.
 * Returns an array of DiscountResult objects.
 */
export function processCart(cartItems, rules) {
  return cartItems.map((item) => applyDiscounts(item, rules))
}

/**
 * Sums the final prices across all results (the cart subtotal before any cart offer).
 */
export function cartTotal(results) {
  return toRupees(results.reduce((sum, r) => sum + toPaise(r.finalPrice), 0))
}

/** Cart-level pricing for a given subtotal (paise). */
function priceCartLevel(subtotalPaise, cartRules) {
  const eligible = cartRules.filter((r) => subtotalPaise >= toPaise(r.minCartValue))
  const { applied, pricePaise } = resolveRules(subtotalPaise, eligible)
  return { applied, finalPaise: settle(pricePaise, subtotalPaise, applied.length > 0) }
}

/**
 * Applies cart-level rules after all item-level discounts.
 * The threshold is checked against the sum of final item prices (what the customer sees),
 * and the discount applies to that sum.
 */
export function applyCartRules(itemResults, rules) {
  const cartRules = rules.filter((r) => r.scope === 'cart')
  const subtotalPaise = itemResults.reduce((sum, r) => sum + toPaise(r.finalPrice), 0)
  const { applied, finalPaise } = priceCartLevel(subtotalPaise, cartRules)

  const notMet = cartRules.filter((r) => subtotalPaise < toPaise(r.minCartValue))

  // Nearest offer the customer could still unlock: simulate the cart at each unmet
  // threshold and keep only offers that would actually be applied there.
  let nextCartOffer = null
  for (const rule of notMet) {
    const thresholdPaise = toPaise(rule.minCartValue)
    const atThreshold = priceCartLevel(thresholdPaise, cartRules)
    if (!atThreshold.applied.some((a) => a.rule === rule)) continue
    const shortByPaise = thresholdPaise - subtotalPaise
    if (nextCartOffer === null || shortByPaise < toPaise(nextCartOffer.shortBy)) {
      nextCartOffer = {
        ruleId: rule.ruleId,
        label: describeAmount(rule),
        minCartValue: rule.minCartValue,
        shortBy: toRupees(shortByPaise),
      }
    }
  }

  return {
    subtotal: toRupees(subtotalPaise),
    cartOffers: applied.map(({ rule, amount }) => ({
      ruleId: rule.ruleId,
      label: cartOfferLabel(rule),
      amount: toRupees(amount),
    })),
    cartDiscount: toRupees(subtotalPaise - finalPaise),
    finalTotal: toRupees(finalPaise),
    nextCartOffer,
    cartRulesNotMet: notMet.map((r) => r.ruleId),
  }
}

/**
 * Prices a whole cart: item-level results plus the cart summary.
 */
export function priceCart(cartItems, rules) {
  const items = processCart(cartItems, rules)
  return { items, cart: applyCartRules(items, rules) }
}
