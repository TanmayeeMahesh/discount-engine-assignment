/**
 * csvParser.js
 *
 * CSV input adapter. Converts raw CSV text into the objects the discount engine
 * expects. papaparse handles the CSV format; validation.js decides whether each
 * row is valid. The same validators are used by every other input path.
 *
 * rules.csv columns:  rule_id, scope, applies_to, type, value, stackable, min_cart_value
 *                     (min_cart_value is optional, so the original 6-column file still loads)
 * cart.csv columns:   item_id, product, brand, platform, base_price
 *
 * Invalid rows are skipped and reported with their row number; valid rows still load.
 */

import Papa from 'papaparse'
import { validateRule, validateCartRow } from './validation.js'

const RULE_COLUMNS = ['rule_id', 'scope', 'applies_to', 'type', 'value', 'stackable']
const CART_COLUMNS = ['item_id', 'product', 'brand', 'platform', 'base_price']

function parseCsv(csvText, requiredColumns) {
  const { data: rows, errors: parseErrors, meta } = Papa.parse(csvText.trim(), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, '_'),
  })

  const missingColumns = requiredColumns.filter((c) => !(meta.fields || []).includes(c))
  if (missingColumns.length > 0) {
    return { fatal: `Missing column${missingColumns.length > 1 ? 's' : ''}: ${missingColumns.join(', ')}` }
  }

  // Row-level CSV problems (e.g. wrong number of fields) skip that row only.
  const badRows = new Map()
  for (const e of parseErrors) {
    if (typeof e.row === 'number') badRows.set(e.row, e.message)
  }
  return { rows, badRows }
}

function parseWith(csvText, requiredColumns, toRaw, validate, idKey, idLabel) {
  const parsed = parseCsv(csvText, requiredColumns)
  if (parsed.fatal) return { data: [], errors: [parsed.fatal] }

  const data = []
  const errors = []
  const seenIds = new Map()

  parsed.rows.forEach((row, i) => {
    const rowNum = i + 2 // +1 for the header, +1 for 1-based numbering
    if (parsed.badRows.has(i)) {
      errors.push(`Row ${rowNum}: ${parsed.badRows.get(i)}`)
      return
    }
    const result = validate(toRaw(row))
    if (!result.ok) {
      errors.push(`Row ${rowNum}: ${result.errors.join('; ')}`)
      return
    }
    const id = result.value[idKey]
    if (seenIds.has(id)) {
      errors.push(`Row ${rowNum}: duplicate ${idLabel} "${id}" (already used in row ${seenIds.get(id)})`)
      return
    }
    seenIds.set(id, rowNum)
    data.push(result.value)
  })

  return { data, errors }
}

/**
 * Parses the raw text of rules.csv into an array of DiscountRule objects.
 * Returns { data, errors } where errors is an array of row-level issues.
 */
export function parseRulesCSV(csvText) {
  return parseWith(
    csvText,
    RULE_COLUMNS,
    (row) => ({
      ruleId: row.rule_id,
      scope: row.scope,
      appliesTo: row.applies_to,
      type: row.type,
      value: row.value,
      stackable: row.stackable,
      minCartValue: row.min_cart_value,
    }),
    validateRule,
    'ruleId',
    'rule_id',
  )
}

/**
 * Parses the raw text of cart.csv into an array of CartItem objects.
 * Returns { data, errors } where errors is an array of row-level issues.
 */
export function parseCartCSV(csvText) {
  return parseWith(
    csvText,
    CART_COLUMNS,
    (row) => ({
      itemId: row.item_id,
      product: row.product,
      brand: row.brand,
      platform: row.platform,
      basePrice: row.base_price,
    }),
    validateCartRow,
    'itemId',
    'item_id',
  )
}
