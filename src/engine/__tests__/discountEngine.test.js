import { describe, it, expect } from 'vitest'
import { priceCart, applyDiscounts, nameKey, ruleMatchesItem } from '../discountEngine.js'

const rule = (ruleId, scope, appliesTo, type, value, stackable, minCartValue) =>
  scope === 'cart'
    ? { ruleId, scope, appliesTo: '', type, value, stackable, minCartValue }
    : { ruleId, scope, appliesTo, type, value, stackable }

const item = (itemId, brand, platform, basePrice, product = itemId) => ({ itemId, product, brand, platform, basePrice })

// The brief's sample data (assignment page 1)
const BRIEF_RULES = [
  rule('RULE-01', 'platform', 'Amazon India', 'percentage', 15, false),
  rule('RULE-02', 'brand', 'Natura Casa', 'flat', 150, false),
  rule('RULE-03', 'platform', 'Flipkart', 'percentage', 10, true),
  rule('RULE-04', 'cart', '', 'percentage', 10, false, 4000),
]
const BRIEF_CART = [
  item('ITEM-01', 'Natura Casa', 'Amazon India', 1299, 'Cushion Cover'),
  item('ITEM-02', 'Natura Casa', 'Flipkart', 849, 'Bed Sheet Set'),
  item('ITEM-03', 'LivSpace Pro', 'Amazon India', 599, 'Wall Shelf'),
  item('ITEM-04', 'LivSpace Pro', 'Noon', 2499, 'Ceramic Vase'),
  item('ITEM-05', 'Nordic Basics', 'Amazon India', 449, 'Cutting Board'),
  item('ITEM-06', 'Nordic Basics', 'Flipkart', 899, 'Desk Organiser'),
]

describe('brief expected results (assignment page 3)', () => {
  const { items, cart } = priceCart(BRIEF_CART, BRIEF_RULES)
  const byId = Object.fromEntries(items.map((r) => [r.itemId, r]))

  it.each([
    ['ITEM-01', 1104, ['RULE-01'], 'Amazon India offer: 15% off'],
    ['ITEM-02', 629, ['RULE-02', 'RULE-03'], 'Natura Casa offer: Rs.150 off + Flipkart offer: 10% off'],
    ['ITEM-03', 509, ['RULE-01'], 'Amazon India offer: 15% off'],
    ['ITEM-04', 2499, [], 'No offers available'],
    ['ITEM-05', 382, ['RULE-01'], 'Amazon India offer: 15% off'],
    ['ITEM-06', 809, ['RULE-03'], 'Flipkart offer: 10% off'],
  ])('%s → Rs.%d', (id, finalPrice, appliedRules, reasoning) => {
    expect(byId[id].finalPrice).toBe(finalPrice)
    expect(byId[id].appliedRules).toEqual(appliedRules)
    expect(byId[id].reasoning).toBe(reasoning)
  })

  it('ITEM-01: RULE-01 (Rs.194.85) beats RULE-02 (Rs.150), and RULE-02 is reported as skipped', () => {
    expect(byId['ITEM-01'].skippedRules).toEqual(['RULE-02'])
    expect(byId['ITEM-01'].totalDiscount).toBe(195)
  })

  it('cart: subtotal 5,932 ≥ 4,000 → RULE-04 → −593 → 5,339', () => {
    expect(cart.subtotal).toBe(5932)
    expect(cart.cartOffers.map((o) => o.ruleId)).toEqual(['RULE-04'])
    expect(cart.cartOffers[0].label).toBe('Cart offer: 10% off')
    expect(cart.cartDiscount).toBe(593)
    expect(cart.finalTotal).toBe(5339)
    expect(cart.nextCartOffer).toBeNull()
  })
})

describe('cart threshold boundaries (checked on the prices the customer sees)', () => {
  const rules = [rule('C1', 'cart', '', 'percentage', 10, false, 4000)]
  it.each([
    [3999, false],
    [4000, true],
    [4001, true],
  ])('subtotal Rs.%d → offer applied: %s', (price, applies) => {
    const { cart } = priceCart([item('A', 'B', 'P', price)], rules)
    expect(cart.cartOffers.length > 0).toBe(applies)
    expect(cart.finalTotal).toBe(applies ? Math.round(price * 0.9) : price)
  })

  it('just below the threshold: no cart offer, but tells the customer how far away it is', () => {
    const { cart } = priceCart([item('A', 'B', 'P', 3932)], rules)
    expect(cart.cartOffers).toEqual([])
    expect(cart.cartDiscount).toBe(0)
    expect(cart.nextCartOffer).toEqual({ ruleId: 'C1', label: '10% off', minCartValue: 4000, shortBy: 68 })
  })

  it('uses rounded item prices: items shown as 1,334 + 1,334 + 1,332 = 4,000 qualify', () => {
    // exact finals ≈1333.50, 1333.50, 1332.40 after a 10% platform discount
    const cartItems = [item('A', 'B', 'X', 1481.67), item('B', 'B', 'X', 1481.67), item('C', 'B', 'X', 1480.44)]
    const r = [rule('P', 'platform', 'X', 'percentage', 10, false), ...rules]
    const { items, cart } = priceCart(cartItems, r)
    expect(items.map((i) => i.finalPrice)).toEqual([1334, 1334, 1332])
    expect(cart.subtotal).toBe(4000)
    expect(cart.cartOffers.map((o) => o.ruleId)).toEqual(['C1'])
  })

  it('does not suggest an offer the customer would not actually get', () => {
    // 15% already applies at 4,000; the 10% at 5,000 is non-stackable and smaller, so it never wins
    const r = [rule('BIG', 'cart', '', 'percentage', 15, false, 4000), rule('SMALL', 'cart', '', 'percentage', 10, false, 5000)]
    const { cart } = priceCart([item('A', 'B', 'P', 4500)], r)
    expect(cart.cartOffers.map((o) => o.ruleId)).toEqual(['BIG'])
    expect(cart.nextCartOffer).toBeNull()
  })
})

describe('several cart rules use the same policy as items', () => {
  it('best non-stackable wins, stackable cart rules apply on top', () => {
    const r = [
      rule('C10', 'cart', '', 'percentage', 10, false, 4000),
      rule('C15', 'cart', '', 'percentage', 15, false, 5000),
      rule('CFLAT', 'cart', '', 'flat', 100, true, 1000),
    ]
    const { cart } = priceCart([item('A', 'B', 'P', 6000)], r)
    expect(cart.cartOffers.map((o) => o.ruleId)).toEqual(['C15', 'CFLAT'])
    expect(cart.finalTotal).toBe(6000 - 900 - 100)
  })

  it('no rules at all: every item has no offer and the total is the subtotal', () => {
    const { items, cart } = priceCart(BRIEF_CART, [])
    expect(items.every((r) => r.reasoning === 'No offers available' && r.finalPrice === r.basePrice)).toBe(true)
    expect(cart.finalTotal).toBe(cart.subtotal)
    expect(cart.cartOffers).toEqual([])
  })
})

describe('discount cap: applied = min(calculated, remaining price)', () => {
  it('Rs.150 flat on a Rs.100 item → Rs.0, never negative', () => {
    const r = applyDiscounts(item('A', 'Natura Casa', 'Noon', 100), BRIEF_RULES)
    expect(r.finalPrice).toBe(0)
    expect(r.totalDiscount).toBe(100)
    expect(r.appliedOffers[0].amount).toBe(100)
    expect(r.reasoning).toBe('Natura Casa offer: Rs.150 off (limited to the item price)')
  })

  it('a stackable rule after the price reaches 0 is skipped, not applied', () => {
    const r = applyDiscounts(item('A', 'Natura Casa', 'Flipkart', 100), BRIEF_RULES)
    expect(r.finalPrice).toBe(0)
    expect(r.skippedOffers).toEqual([expect.objectContaining({ ruleId: 'RULE-03', reason: 'nothing left to discount' })])
  })

  it('the winner is chosen on capped savings', () => {
    // On a Rs.300 item a Rs.500 flat saves Rs.300, a 15% saves Rs.45; the flat still wins, reported as Rs.300
    const r = applyDiscounts(item('A', 'B', 'P', 300), [rule('PCT', 'platform', 'P', 'percentage', 15, false), rule('FLAT', 'brand', 'B', 'flat', 500, false)])
    expect(r.appliedOffers).toEqual([expect.objectContaining({ ruleId: 'FLAT', amount: 300 })])
  })
})

describe('stacking order: percentages before flat amounts (biggest saving)', () => {
  const pct = rule('S-PCT', 'brand', 'B', 'percentage', 10, true)
  const flat = rule('S-FLAT', 'platform', 'P', 'flat', 100, true)
  it.each([
    ['flat listed first', [flat, pct]],
    ['percentage listed first', [pct, flat]],
  ])('%s → Rs.800 either way', (_, rules) => {
    const r = applyDiscounts(item('A', 'B', 'P', 1000), rules)
    expect(r.finalPrice).toBe(800)
    expect(r.appliedRules).toEqual(['S-PCT', 'S-FLAT'])
  })

  it('the winning non-stackable rule still applies first (ITEM-02 stays Rs.629)', () => {
    expect(applyDiscounts(BRIEF_CART[1], BRIEF_RULES).finalPrice).toBe(629)
  })
})

describe('ties between non-stackable rules', () => {
  it('equal savings → the earlier rule wins; the price is the same either way', () => {
    const a = rule('FIRST', 'brand', 'B', 'flat', 100, false)
    const b = rule('SECOND', 'platform', 'P', 'percentage', 10, false)
    const r = applyDiscounts(item('A', 'B', 'P', 1000), [a, b])
    expect(r.appliedRules).toEqual(['FIRST'])
    expect(r.finalPrice).toBe(900)
  })
})

describe('money: paise kept exactly, rounded once per item', () => {
  it('Rs.45 at 30% off is Rs.31.50 → Rs.32 (plain JS decimals would give 31)', () => {
    expect(applyDiscounts(item('A', 'B', 'P', 45), [rule('R', 'brand', 'B', 'percentage', 30, false)]).finalPrice).toBe(32)
  })

  it('a base price with paise is kept as given, and the discounted price is rounded to the rupee', () => {
    const r = applyDiscounts(item('A', 'B', 'P', 449.5), [rule('R', 'brand', 'B', 'percentage', 15, false)])
    expect(r.basePrice).toBe(449.5)
    expect(r.finalPrice).toBe(382) // 382.075 → 382
    expect(r.totalDiscount).toBe(67.5)
  })

  it('a price no offer touched is never rounded (Rs.2,499.60 must not become Rs.2,500)', () => {
    const r = applyDiscounts(item('A', 'B', 'P', 2499.6), [])
    expect(r.finalPrice).toBe(2499.6)
    expect(r.totalDiscount).toBe(0)
  })

  it('rounding never pushes a discounted price above its base price', () => {
    // 99.60 − 0.05% ≈ 99.55 would round up to 100
    const r = applyDiscounts(item('A', 'B', 'P', 99.6), [rule('R', 'brand', 'B', 'percentage', 0.05, false)])
    expect(r.finalPrice).toBeLessThanOrEqual(99.6)
  })
})

describe('name matching ignores case, punctuation and spacing — nothing fuzzier', () => {
  it.each(['Natura Casa', 'NATURA CASA', 'natura-casa', 'natura  casa', ' NaturaCasa '])('"%s" matches Natura Casa', (name) => {
    expect(ruleMatchesItem(BRIEF_CART[0], rule('R', 'brand', name, 'flat', 1, false))).toBe(true)
  })

  it('Amazon India and Amazon UAE stay different platforms', () => {
    expect(nameKey('Amazon India')).not.toBe(nameKey('Amazon UAE'))
    expect(ruleMatchesItem(BRIEF_CART[0], rule('R', 'platform', 'Amazon UAE', 'flat', 1, false))).toBe(false)
  })

  it('a partial name does not match in the engine (the text-rule path resolves names before this)', () => {
    expect(ruleMatchesItem(BRIEF_CART[0], rule('R', 'platform', 'Amazon', 'flat', 1, false))).toBe(false)
  })

  it('cart rules never match an individual item', () => {
    expect(ruleMatchesItem(BRIEF_CART[0], BRIEF_RULES[3])).toBe(false)
  })
})
