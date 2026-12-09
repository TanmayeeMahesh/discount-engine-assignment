import { describe, it, expect } from 'vitest'
import { appReducer, initialState } from '../appState.js'

const T1 = new Date('2026-01-15T10:00:00')
const T2 = new Date('2026-01-15T10:05:00')

const RULE_A = { ruleId: 'RULE-01', scope: 'platform', appliesTo: 'Amazon India', type: 'percentage', value: 15, stackable: false }
const RULE_B = { ruleId: 'RULE-02', scope: 'brand', appliesTo: 'Natura Casa', type: 'flat', value: 150, stackable: false }
const ITEM_1 = { itemId: 'ITEM-01', product: 'Cushion Cover', brand: 'Natura Casa', platform: 'Amazon India', basePrice: 1299 }
const ITEM_2 = { itemId: 'ITEM-02', product: 'Bed Sheet Set', brand: 'Natura Casa', platform: 'Flipkart', basePrice: 849 }

const loadRules = (state, data, errors = [], fileName = 'rules.csv', at = T1) =>
  appReducer(state, { type: 'rulesLoaded', data, errors, fileName, at })
const loadCart = (state, data, errors = [], fileName = 'cart.csv', at = T1) =>
  appReducer(state, { type: 'cartLoaded', data, errors, fileName, at })

describe('appReducer', () => {
  it('loads rules and records why prices changed', () => {
    const s = loadRules(initialState, [RULE_A, RULE_B])
    expect(s.rules).toEqual([RULE_A, RULE_B])
    expect(s.rulesSource).toBe('rules.csv')
    expect(s.lastChange).toEqual({ at: T1, reason: 'Rules loaded from rules.csv' })
  })

  it('replacing the cart keeps the active rules', () => {
    let s = loadRules(initialState, [RULE_A])
    s = loadCart(s, [ITEM_1])
    s = loadCart(s, [ITEM_2], [], 'order.csv', T2)
    expect(s.rules).toEqual([RULE_A])
    expect(s.cart).toEqual([ITEM_2])
    expect(s.cartSource).toBe('order.csv')
    expect(s.lastChange).toEqual({ at: T2, reason: 'Cart loaded from order.csv' })
  })

  it('a partial file loads its valid rows and keeps the row errors', () => {
    const s = loadCart(initialState, [ITEM_1], ['Row 3: base_price is missing'])
    expect(s.cart).toEqual([ITEM_1])
    expect(s.cartUpload).toEqual({ fileName: 'cart.csv', loaded: 1, errors: ['Row 3: base_price is missing'], keptPrevious: false })
  })

  it('a file with no valid rows keeps the previous data and timestamp', () => {
    let s = loadCart(initialState, [ITEM_1])
    s = loadCart(s, [], ['Missing column: base_price'], 'broken.csv', T2)
    expect(s.cart).toEqual([ITEM_1])
    expect(s.cartSource).toBe('cart.csv')
    expect(s.cartUpload).toEqual({ fileName: 'broken.csv', loaded: 0, errors: ['Missing column: base_price'], keptPrevious: true })
    expect(s.lastChange).toEqual({ at: T1, reason: 'Cart loaded from cart.csv' })
  })

  it('a good upload clears the errors of an earlier bad one', () => {
    let s = loadRules(initialState, [], ['Missing column: scope'], 'bad.csv')
    s = loadRules(s, [RULE_A], [], 'rules.csv', T2)
    expect(s.rulesUpload.errors).toEqual([])
    expect(s.rulesUpload.keptPrevious).toBe(false)
  })

  it('removes a rule and records it', () => {
    let s = loadRules(initialState, [RULE_A, RULE_B])
    s = appReducer(s, { type: 'ruleRemoved', ruleId: 'RULE-01', at: T2 })
    expect(s.rules).toEqual([RULE_B])
    expect(s.lastChange).toEqual({ at: T2, reason: 'Rule RULE-01 removed' })
  })

  it('adds a confirmed text rule and records it', () => {
    let s = loadRules(initialState, [RULE_A])
    s = appReducer(s, { type: 'ruleAdded', rule: RULE_B, at: T2 })
    expect(s.rules).toEqual([RULE_A, RULE_B])
    expect(s.textRuleIds).toEqual(['RULE-02'])
    expect(s.lastChange).toEqual({ at: T2, reason: 'New rule RULE-02 added' })
  })

  it('a rules file replaces text rules and says so', () => {
    let s = loadRules(initialState, [RULE_A])
    s = appReducer(s, { type: 'ruleAdded', rule: RULE_B, at: T1 })
    s = loadRules(s, [RULE_A], [], 'rules.csv', T2)
    expect(s.rules).toEqual([RULE_A])
    expect(s.textRuleIds).toEqual([])
    expect(s.lastChange.reason).toBe('Rules loaded from rules.csv · replaced 1 rule added by text')
  })

  it('a failed rules file keeps the text rules', () => {
    let s = appReducer(initialState, { type: 'ruleAdded', rule: RULE_B, at: T1 })
    s = loadRules(s, [], ['Missing column: scope'], 'bad.csv', T2)
    expect(s.rules).toEqual([RULE_B])
    expect(s.textRuleIds).toEqual(['RULE-02'])
  })

  it('removing a text rule forgets it was added by text', () => {
    let s = appReducer(initialState, { type: 'ruleAdded', rule: RULE_B, at: T1 })
    s = appReducer(s, { type: 'ruleRemoved', ruleId: 'RULE-02', at: T2 })
    expect(s.textRuleIds).toEqual([])
  })

  it('removes a cart item and records it', () => {
    let s = loadCart(initialState, [ITEM_1, ITEM_2])
    s = appReducer(s, { type: 'itemRemoved', itemId: 'ITEM-01', at: T2 })
    expect(s.cart).toEqual([ITEM_2])
    expect(s.lastChange).toEqual({ at: T2, reason: 'Cushion Cover removed from the cart' })
  })

  it('removing an unknown item changes nothing', () => {
    const s = loadCart(initialState, [ITEM_1])
    expect(appReducer(s, { type: 'itemRemoved', itemId: 'ITEM-99', at: T2 })).toBe(s)
  })

  it('removing an unknown rule changes nothing', () => {
    const s = loadRules(initialState, [RULE_A])
    expect(appReducer(s, { type: 'ruleRemoved', ruleId: 'RULE-99', at: T2 })).toBe(s)
  })
})
