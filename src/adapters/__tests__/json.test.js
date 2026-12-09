import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseCartJSON } from '../json.js'
import { parseRulesCSV } from '../../engine/csvParser.js'
import { priceCart } from '../../engine/discountEngine.js'

const sample = (name) => readFileSync(fileURLToPath(new URL(`../../../sample-data/${name}`, import.meta.url)), 'utf8')

const VASE = { itemId: 'ITEM-01', product: 'Ceramic Vase', brand: 'LivSpace Pro', platform: 'Noon', basePrice: 2499 }

describe('parseCartJSON', () => {
  it("reads the sample cart, and pricing it gives the brief's Rs.5,339", () => {
    const { data, errors } = parseCartJSON(sample('cart.json'))
    expect(errors).toEqual([])
    expect(data).toHaveLength(6)
    const rules = parseRulesCSV(sample('rules.csv')).data
    expect(priceCart(data, rules).cart.finalTotal).toBe(5339)
  })

  it('accepts a bare list, snake_case keys, text prices and missing IDs', () => {
    const json = JSON.stringify([{ product: 'Ceramic Vase', brand: 'LivSpace Pro', platform: 'Noon', base_price: 'Rs.2,499' }])
    expect(parseCartJSON(json)).toEqual({ data: [VASE], errors: [] })
  })

  it('skips an invalid item, keeps the rest, and says which item and why', () => {
    const json = JSON.stringify([
      { product: 'Ceramic Vase', brand: 'LivSpace Pro', platform: 'Noon', basePrice: 2499 },
      { product: 'Floor Lamp', platform: 'Noon', basePrice: 'cheap' },
      'not an item',
    ])
    const { data, errors } = parseCartJSON(json)
    expect(data).toEqual([VASE])
    expect(errors).toEqual([
      'Item 2: missing brand; base_price "cheap" is not a valid number',
      'Item 3: expected an object with product, brand, platform and basePrice',
    ])
  })

  it('reports a duplicate itemId', () => {
    const json = JSON.stringify([{ ...VASE }, { ...VASE, product: 'Another Vase' }])
    expect(parseCartJSON(json).errors[0]).toMatch(/^Item 2: duplicate itemId "ITEM-01"/)
  })

  it('reports invalid JSON without crashing', () => {
    const { data, errors } = parseCartJSON('{ "items": [ ')
    expect(data).toEqual([])
    expect(errors[0]).toMatch(/^Not valid JSON: /)
  })

  it('reports JSON with no item list', () => {
    expect(parseCartJSON('{ "cart": [] }').errors).toEqual(['Expected a list of items, or an object with an "items" list.'])
  })
})
