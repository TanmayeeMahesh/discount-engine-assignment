import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseRulesCSV, parseCartCSV } from '../csvParser.js'

const sample = (name) => readFileSync(fileURLToPath(new URL(`../../../sample-data/${name}`, import.meta.url)), 'utf8')

describe('rules.csv', () => {
  it("loads the brief's 4 rules, including the cart rule", () => {
    const { data, errors } = parseRulesCSV(sample('rules.csv'))
    expect(errors).toEqual([])
    expect(data.map((r) => r.ruleId)).toEqual(['RULE-01', 'RULE-02', 'RULE-03', 'RULE-04'])
    expect(data[3]).toEqual({ ruleId: 'RULE-04', scope: 'cart', appliesTo: '', type: 'percentage', value: 10, stackable: false, minCartValue: 4000 })
  })

  it('still loads the original 6-column file (no min_cart_value column)', () => {
    const csv = 'rule_id,scope,applies_to,type,value,stackable\nRULE-01,platform,Amazon India,percentage,15,false\n'
    expect(parseRulesCSV(csv)).toEqual({
      data: [{ ruleId: 'RULE-01', scope: 'platform', appliesTo: 'Amazon India', type: 'percentage', value: 15, stackable: false }],
      errors: [],
    })
  })

  it('reports each bad row with its row number and keeps the good rows', () => {
    const csv = [
      'rule_id,scope,applies_to,type,value,stackable,min_cart_value',
      'R1,platform,Amazon India,percentage,15,false,',
      'R2,brand,Natura Casa,flat,12abc,false,',
      'R3,brand,Natura Casa,percentage,150,false,',
      'R4,brand,Natura Casa,flat,100,flase,',
      'R5,cart,,percentage,10,false,',
      'R6,brand,Natura Casa,flat,100,false,4000',
      'R7,region,India,flat,100,false,',
      'R1,brand,Natura Casa,flat,100,false,',
      'R8,brand,,flat,100,false,',
    ].join('\n')
    const { data, errors } = parseRulesCSV(csv)
    expect(data.map((r) => r.ruleId)).toEqual(['R1'])
    expect(errors).toEqual([
      'Row 3: value "12abc" is not a valid number',
      "Row 4: a percentage can't be more than 100, got 150",
      'Row 5: stackable must be true or false, got "flase"',
      'Row 6: min_cart_value is required for a cart rule',
      'Row 7: min_cart_value only applies to cart rules',
      'Row 8: scope must be "brand", "platform" or "cart", got "region"',
      'Row 9: duplicate rule_id "R1" (already used in row 2)',
      'Row 10: applies_to is required for a brand rule',
    ])
  })

  it('rejects the file once when a required column is missing', () => {
    expect(parseRulesCSV('rule_id,scope,applies_to,type,value\nR1,brand,X,flat,1\n')).toEqual({ data: [], errors: ['Missing column: stackable'] })
  })
})

describe('cart.csv', () => {
  it('loads the sample cart', () => {
    const { data, errors } = parseCartCSV(sample('cart.csv'))
    expect(errors).toEqual([])
    expect(data).toHaveLength(6)
    expect(data[0]).toEqual({ itemId: 'ITEM-01', product: 'Cushion Cover', brand: 'Natura Casa', platform: 'Amazon India', basePrice: 1299 })
  })

  it('keeps paise and accepts "Rs." and commas in prices', () => {
    const csv = 'item_id,product,brand,platform,base_price\nA,P,B,X,449.50\nB,P,B,X,"Rs.1,299"\n'
    expect(parseCartCSV(csv).data.map((i) => i.basePrice)).toEqual([449.5, 1299])
  })

  it('reports invalid rows and duplicate IDs', () => {
    const csv = [
      'item_id,product,brand,platform,base_price',
      'A,P,B,X,100',
      'B,P,,X,100',
      'C,P,B,X,-5',
      'D,P,B,X,1.999',
      'A,P,B,X,100',
    ].join('\n')
    const { data, errors } = parseCartCSV(csv)
    expect(data.map((i) => i.itemId)).toEqual(['A'])
    expect(errors).toEqual([
      'Row 3: missing brand',
      'Row 4: base_price must be greater than 0, got -5',
      'Row 5: base_price "1.999" has more than 2 decimal places',
      'Row 6: duplicate item_id "A" (already used in row 2)',
    ])
  })
})
