/**
 * cartFromTextItems.js
 *
 * Pure: turns positioned text from a PDF into cart items. No pdf.js here, so it
 * is tested with plain arrays.
 *
 * Input: [{ str, x, y, width, page }] (PDF coordinates: y grows upwards).
 * Output: { data: CartItem[], errors: string[] }, the same shape as the CSV parser.
 *
 * Expected layout (from the brief): a header row "Product  Brand  Platform  Base Price"
 * with each column's values left-aligned under its header. Anything above the header
 * (order number, date), separator lines and total lines are ignored.
 *
 * Why positions and not spaces: "Natura Casa" contains a space, so splitting a line
 * on spaces can't tell one cell from the next. Columns come from where the header
 * words sit on the page.
 */

import { validateCartRow } from '../../engine/validation.js'

const HEADER_WORDS = ['product', 'brand', 'platform', 'base price']
const FIELDS = ['product', 'brand', 'platform', 'basePrice']
const SAME_LINE = 2 // points; text this close vertically is one line
const COLUMN_SLACK = 3 // points; a value may start slightly left of its header
const SEPARATOR = /^[\s\-–—_=─━|.]*$/
const TOTAL_LINE = /^(sub\s*)?total\b/i

/** Groups text items into lines, top to bottom, page by page. */
function toLines(items) {
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)
  const lines = []
  for (const item of sorted) {
    const line = lines[lines.length - 1]
    if (line && line.page === item.page && Math.abs(line.y - item.y) <= SAME_LINE) line.items.push(item)
    else lines.push({ page: item.page, y: item.y, items: [item] })
  }
  return lines.map((line) => ({ ...line, chars: toChars(line.items) }))
}

/**
 * Splits a line into characters with an estimated x each, so a PDF that writes a
 * whole line as one string ("Cushion Cover   Natura Casa ...") and one that writes
 * each cell separately are read the same way.
 */
function toChars(items) {
  const chars = []
  for (const item of [...items].sort((a, b) => a.x - b.x)) {
    const glyphs = [...item.str]
    const step = glyphs.length > 0 ? item.width / glyphs.length : 0
    if (chars.length > 0) chars.push({ ch: ' ', x: item.x }) // separate items
    glyphs.forEach((ch, i) => chars.push({ ch, x: item.x + step * i }))
  }
  return chars
}

const lineText = (line) => line.chars.map((c) => c.ch).join('').replace(/\s+/g, ' ').trim()

/** Returns the x where each header word starts, or null if this line isn't the header. */
function headerColumns(line) {
  const text = line.chars.map((c) => c.ch.toLowerCase()).join('')
  const starts = []
  let from = 0
  for (const word of HEADER_WORDS) {
    const at = text.slice(from).search(new RegExp(word.replace(' ', '\\s+')))
    if (at === -1) return null
    starts.push(line.chars[from + at].x)
    from += at + word.length
  }
  return starts
}

/** Reads a data line into the four cells using the header's column edges. */
function toCells(line, columnStarts) {
  const cells = ['', '', '', '']
  for (const { ch, x } of line.chars) {
    let col = 0
    while (col + 1 < columnStarts.length && x >= columnStarts[col + 1] - COLUMN_SLACK) col++
    cells[col] += ch
  }
  return cells.map((c) => c.replace(/\s+/g, ' ').trim())
}

export function cartFromTextItems(items) {
  const lines = toLines(items)
  const headerIndex = lines.findIndex((line) => headerColumns(line) !== null)
  if (headerIndex === -1) {
    return {
      data: [],
      errors: ['No table header found. The PDF needs a header row with the columns Product, Brand, Platform and Base Price.'],
    }
  }
  const columnStarts = headerColumns(lines[headerIndex])

  const data = []
  const errors = []
  let rowNum = 0
  for (const line of lines.slice(headerIndex + 1)) {
    const text = lineText(line)
    if (SEPARATOR.test(text) || TOTAL_LINE.test(text) || headerColumns(line) !== null) continue
    rowNum++
    const cells = toCells(line, columnStarts)
    const raw = Object.fromEntries(FIELDS.map((f, i) => [f, cells[i]]))
    const result = validateCartRow({ ...raw, itemId: `ITEM-${String(data.length + 1).padStart(2, '0')}` })
    if (result.ok) data.push(result.value)
    else errors.push(`Row ${rowNum}: ${result.errors.join('; ')} — "${text}"`)
  }

  if (data.length === 0 && errors.length === 0) {
    errors.push('The table has a header but no item rows.')
  }
  return { data, errors }
}
