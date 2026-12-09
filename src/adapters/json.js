/**
 * json.js
 *
 * JSON cart adapter, the shape an API or another system would send:
 *   [ { "product": "...", "brand": "...", "platform": "...", "basePrice": 1299 }, ... ]
 * or { "items": [ ... ] }. Keys may be camelCase or snake_case (basePrice / base_price),
 * prices may be numbers or text ("Rs.1,299"), and itemId is optional.
 *
 * Like every cart adapter, it only maps its format onto raw rows; validateCartRow()
 * decides what is valid. Invalid items are skipped and reported; the rest load.
 */

import { validateCartRow } from '../engine/validation.js'

export const MAX_JSON_BYTES = 1024 * 1024

const pick = (obj, ...keys) => keys.map((k) => obj[k]).find((v) => v !== undefined)
const defaultId = (n) => `ITEM-${String(n).padStart(2, '0')}`

export function parseCartJSON(text) {
  let parsed
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return { data: [], errors: [`Not valid JSON: ${err.message}`] }
  }

  const items = Array.isArray(parsed) ? parsed : parsed?.items
  if (!Array.isArray(items)) {
    return { data: [], errors: ['Expected a list of items, or an object with an "items" list.'] }
  }

  const data = []
  const errors = []
  const seenIds = new Map()
  items.forEach((item, i) => {
    const n = i + 1
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`Item ${n}: expected an object with product, brand, platform and basePrice`)
      return
    }
    const result = validateCartRow({
      itemId: pick(item, 'itemId', 'item_id') ?? defaultId(n),
      product: item.product,
      brand: item.brand,
      platform: item.platform,
      basePrice: pick(item, 'basePrice', 'base_price'),
    })
    if (!result.ok) {
      errors.push(`Item ${n}: ${result.errors.join('; ')}`)
      return
    }
    const id = result.value.itemId
    if (seenIds.has(id)) {
      errors.push(`Item ${n}: duplicate itemId "${id}" (already used by item ${seenIds.get(id)})`)
      return
    }
    seenIds.set(id, n)
    data.push(result.value)
  })

  return { data, errors }
}
