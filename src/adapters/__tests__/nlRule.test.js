import { describe, it, expect } from 'vitest'
import {
  TEXT_MAX, TEXT_MIN, buildRule, describeRule, findDuplicate, matchCount, nextRuleId,
  numbersInText, requestRuleExtraction, reviewExtraction, summariseRule,
} from '../nlRule.js'
import { priceCart } from '../../engine/discountEngine.js'
import { TEXT_MAX as SERVER_TEXT_MAX, TEXT_MIN as SERVER_TEXT_MIN } from '../../../api/parse-rule.js'

const KNOWN = {
  brands: ['Natura Casa', 'LivSpace Pro', 'Nordic Basics'],
  platforms: ['Amazon India', 'Flipkart', 'Noon'],
}

/** An extraction as the parser returns it; unstated fields are null. */
const extraction = (fields) => ({
  scope: null, applies_to_as_written: null, applies_to_resolved: null,
  type: null, value: null, min_cart_value: null, stackable: null, ...fields,
})

const BRIEF_RULES = [
  { ruleId: 'RULE-01', scope: 'platform', appliesTo: 'Amazon India', type: 'percentage', value: 15, stackable: false },
  { ruleId: 'RULE-02', scope: 'brand', appliesTo: 'Natura Casa', type: 'flat', value: 150, stackable: false },
  { ruleId: 'RULE-03', scope: 'platform', appliesTo: 'Flipkart', type: 'percentage', value: 10, stackable: true },
  { ruleId: 'RULE-04', scope: 'cart', appliesTo: '', type: 'percentage', value: 10, stackable: false, minCartValue: 4000 },
]

const BRIEF_CART = [
  { itemId: 'ITEM-01', product: 'Cushion Cover', brand: 'Natura Casa', platform: 'Amazon India', basePrice: 1299 },
  { itemId: 'ITEM-02', product: 'Bed Sheet Set', brand: 'Natura Casa', platform: 'Flipkart', basePrice: 849 },
  { itemId: 'ITEM-03', product: 'Wall Shelf', brand: 'LivSpace Pro', platform: 'Amazon India', basePrice: 599 },
  { itemId: 'ITEM-04', product: 'Ceramic Vase', brand: 'LivSpace Pro', platform: 'Noon', basePrice: 2499 },
  { itemId: 'ITEM-05', product: 'Cutting Board', brand: 'Nordic Basics', platform: 'Amazon India', basePrice: 449 },
  { itemId: 'ITEM-06', product: 'Desk Organiser', brand: 'Nordic Basics', platform: 'Flipkart', basePrice: 899 },
]

/** Runs gates 1-4 the way the confirmation card does. */
function toRule(text, fields, filled) {
  const review = reviewExtraction(extraction(fields), text, KNOWN)
  expect(review.kind).toBe('draft')
  const built = buildRule(review.draft, 'RULE-05', filled)
  expect(built.ok).toBe(true)
  return { review, rule: built.value }
}

describe("the brief's four examples", () => {
  it('"20% off for Natura Casa brand, stackable with other offers"', () => {
    const { review, rule } = toRule('20% off for Natura Casa brand, stackable with other offers', {
      scope: 'brand', applies_to_as_written: 'Natura Casa', applies_to_resolved: 'Natura Casa', type: 'percentage', value: 20, stackable: true,
    })
    expect(review.stackableStated).toBe(true)
    expect(rule).toEqual({ ruleId: 'RULE-05', scope: 'brand', appliesTo: 'Natura Casa', type: 'percentage', value: 20, stackable: true })
    expect(describeRule(rule)).toBe('scope: Brand · applies to: Natura Casa · type: Percentage · value: 20% · stackable: Yes')
    expect(summariseRule(rule)).toBe('Natura Casa products: 20% off, stacks with other offers')
  })

  it('"Rs.100 flat discount on all Flipkart items": stackable not stated defaults to No', () => {
    const { review, rule } = toRule('Rs.100 flat discount on all Flipkart items', {
      scope: 'platform', applies_to_as_written: 'Flipkart', applies_to_resolved: 'Flipkart', type: 'flat', value: 100,
    })
    expect(review.stackableStated).toBe(false)
    expect(rule.stackable).toBe(false)
    expect(describeRule(rule)).toBe('scope: Platform · applies to: Flipkart · type: Flat · value: Rs.100 · stackable: No')
  })

  it('"10% off if cart value is more than Rs.5,000"', () => {
    const { rule } = toRule('10% off if cart value is more than Rs.5,000', {
      scope: 'cart', type: 'percentage', value: 10, min_cart_value: 5000,
    })
    expect(rule).toEqual({ ruleId: 'RULE-05', scope: 'cart', appliesTo: '', type: 'percentage', value: 10, stackable: false, minCartValue: 5000 })
    expect(describeRule(rule)).toBe('scope: Cart · type: Percentage · value: 10% · min cart value: Rs.5,000 · stackable: No')
  })

  it('"Give a discount for big orders" is unresolvable and says what is missing', () => {
    const review = reviewExtraction(extraction({ scope: 'cart' }), 'Give a discount for big orders', KNOWN)
    expect(review.kind).toBe('unresolvable')
    expect(review.missing).toEqual(['minCartValue', 'type', 'value'])
    expect(review.message).toMatch(/minimum cart value.*discount type.*discount amount/)
    expect(review.message).toMatch(/Please be more specific/)
  })
})

describe('missing fields', () => {
  it('exactly one missing field becomes a draft that asks for it', () => {
    const review = reviewExtraction(extraction({ scope: 'cart', type: 'percentage', value: 10 }), '10% off for big orders', KNOWN)
    expect(review).toMatchObject({ kind: 'draft', missing: ['minCartValue'] })
    expect(buildRule(review.draft, 'RULE-05', { minCartValue: 'Rs.5,000' }).value.minCartValue).toBe(5000)
  })

  it('a value typed into the card goes through the same validator as CSV', () => {
    const review = reviewExtraction(extraction({ scope: 'cart', type: 'percentage', value: 10 }), '10% off for big orders', KNOWN)
    const built = buildRule(review.draft, 'RULE-05', { minCartValue: 'lots' })
    expect(built.ok).toBe(false)
    expect(built.errors[0]).toMatch(/min_cart_value/)
  })

  it('a missing brand or platform name is the one field asked for', () => {
    const review = reviewExtraction(extraction({ scope: 'brand', type: 'flat', value: 50 }), 'Rs.50 off this brand', KNOWN)
    expect(review).toMatchObject({ kind: 'draft', missing: ['appliesTo'] })
  })
})

describe('guards against the parser inventing things', () => {
  it('rejects a number that is not in the text', () => {
    const review = reviewExtraction(
      extraction({ scope: 'brand', applies_to_as_written: 'Natura Casa', applies_to_resolved: 'Natura Casa', type: 'percentage', value: 25 }),
      '20% off Natura Casa', KNOWN,
    )
    expect(review.kind).toBe('rejected')
    expect(review.message).toMatch(/25/)
  })

  it('rejects a name that is neither known nor in the text', () => {
    const review = reviewExtraction(
      extraction({ scope: 'brand', applies_to_resolved: 'H&M', type: 'percentage', value: 10 }),
      '10% off for Zara products', KNOWN,
    )
    expect(review).toMatchObject({ kind: 'rejected' })
    expect(review.message).toMatch(/H&M/)
  })

  it('accepts a typo the parser corrected to a known name', () => {
    const { rule } = toRule('20% off natural casa', {
      scope: 'brand', applies_to_as_written: 'natural casa', applies_to_resolved: 'Natura Casa', type: 'percentage', value: 20,
    })
    expect(rule.appliesTo).toBe('Natura Casa')
  })

  it('treats "amazon" as Amazon India when that is the only Amazon', () => {
    const { rule } = toRule('5% off on amazon', {
      scope: 'platform', applies_to_as_written: 'amazon', applies_to_resolved: 'Amazon India', type: 'percentage', value: 5,
    })
    expect(rule.appliesTo).toBe('Amazon India')
  })

  it('accepts a brand not in this cart when the user typed it, and matches 0 items', () => {
    const { rule } = toRule('15% off IKEA products', {
      scope: 'brand', applies_to_as_written: 'IKEA', type: 'percentage', value: 15,
    })
    expect(rule.appliesTo).toBe('IKEA')
    expect(matchCount(rule, BRIEF_CART)).toBe(0)
  })

  it('rejects a brand offer with a cart threshold, which the engine cannot express', () => {
    const review = reviewExtraction(
      extraction({ scope: 'brand', applies_to_as_written: 'Natura Casa', applies_to_resolved: 'Natura Casa', type: 'percentage', value: 10, min_cart_value: 2000 }),
      '10% off Natura Casa when you spend Rs.2,000', KNOWN,
    )
    expect(review.kind).toBe('rejected')
  })
})

describe('helpers', () => {
  it('finds every number written in the text', () => {
    expect(numbersInText('Rs.5,000 or 20% or 5k or ₹100, and 2.5')).toEqual([5000, 20, 5000, 100, 2.5])
  })

  it('blocks a rule identical to an active one', () => {
    const { rule } = toRule('Rs.150 off Natura Casa', {
      scope: 'brand', applies_to_as_written: 'Natura Casa', applies_to_resolved: 'Natura Casa', type: 'flat', value: 150,
    })
    expect(findDuplicate(rule, BRIEF_RULES).ruleId).toBe('RULE-02')
  })

  it('gives the next free rule ID', () => {
    expect(nextRuleId(BRIEF_RULES)).toBe('RULE-05')
    expect(nextRuleId([])).toBe('RULE-01')
    expect(nextRuleId([{ ruleId: 'RULE-12' }, { ruleId: 'PROMO' }])).toBe('RULE-13')
  })

  it('counts the cart items a rule matches', () => {
    expect(matchCount(BRIEF_RULES[0], BRIEF_CART)).toBe(3)
    expect(matchCount(BRIEF_RULES[3], BRIEF_CART)).toBeNull()
  })

  it('uses the same text limits as the server', () => {
    expect([TEXT_MIN, TEXT_MAX]).toEqual([SERVER_TEXT_MIN, SERVER_TEXT_MAX])
  })
})

describe('customer-facing labels after a text rule is added', () => {
  it('re-prices the brief cart with the new rule and explains each item', () => {
    const { rule } = toRule('20% off for Natura Casa brand, stackable with other offers', {
      scope: 'brand', applies_to_as_written: 'Natura Casa', applies_to_resolved: 'Natura Casa', type: 'percentage', value: 20, stackable: true,
    })
    const { items, cart } = priceCart(BRIEF_CART, [...BRIEF_RULES, rule])
    const byId = Object.fromEntries(items.map((i) => [i.itemId, i]))

    expect(byId['ITEM-01'].reasoning).toBe('Amazon India offer: 15% off + Natura Casa offer: 20% off')
    expect(byId['ITEM-01'].finalPrice).toBe(883)
    expect(byId['ITEM-02'].reasoning).toBe('Natura Casa offer: Rs.150 off + Flipkart offer: 10% off + Natura Casa offer: 20% off')
    expect(byId['ITEM-02'].finalPrice).toBe(503)
    expect(byId['ITEM-04'].reasoning).toBe('No offers available')
    expect(cart.subtotal).toBe(5585)
  })
})

describe('requestRuleExtraction', () => {
  const respond = (body, status = 200) => async () => ({ status, json: async () => body })

  it('returns the extraction on success', async () => {
    const fields = extraction({ scope: 'cart' })
    expect(await requestRuleExtraction('x', KNOWN, respond({ ok: true, extraction: fields }))).toEqual({ ok: true, extraction: fields })
  })

  it("passes on the server's friendly message", async () => {
    const result = await requestRuleExtraction('x', KNOWN, respond({ ok: false, code: 'refused', message: 'Declined.' }, 422))
    expect(result).toEqual({ ok: false, message: 'Declined.' })
  })

  it('handles a network failure without throwing', async () => {
    const result = await requestRuleExtraction('x', KNOWN, async () => { throw new TypeError('Failed to fetch') })
    expect(result.ok).toBe(false)
    expect(result.message).toMatch(/Couldn't reach/)
  })

  it('handles a response that is not JSON', async () => {
    const result = await requestRuleExtraction('x', KNOWN, async () => ({ status: 504, json: async () => { throw new SyntaxError() } }))
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/status 504/) })
  })
})
