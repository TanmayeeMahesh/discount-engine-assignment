import { describe, it, expect } from 'vitest'
import { cartFromTextItems } from '../cartFromTextItems.js'

// Column x positions and a monospace character width, as in the brief's sample.
const COLS = [50, 170, 290, 410]
const CHAR = 6

/** A PDF that writes each cell as its own piece of text. */
const cellLine = (cells, y, page = 1) =>
  cells.map((str, i) => ({ str, x: COLS[i], y, width: str.length * CHAR, page })).filter((it) => it.str !== '')

/** A PDF that writes a whole line as one string, padded with spaces. */
function textLine(cells, y, page = 1) {
  let s = ''
  cells.forEach((cell, i) => { s = s.padEnd((COLS[i] - COLS[0]) / CHAR, ' ') + cell })
  return [{ str: s, x: COLS[0], y, width: s.length * CHAR, page }]
}

const HEADER = ['Product', 'Brand', 'Platform', 'Base Price']
const ROWS = [
  ['Cushion Cover', 'Natura Casa', 'Amazon India', 'Rs.1,299'],
  ['Bed Sheet Set', 'Natura Casa', 'Flipkart', 'Rs.849'],
  ['Wall Shelf', 'LivSpace Pro', 'Amazon India', 'Rs.599'],
  ['Ceramic Vase', 'LivSpace Pro', 'Noon', 'Rs.2,499'],
  ['Cutting Board', 'Nordic Basics', 'Amazon India', 'Rs.449'],
  ['Desk Organiser', 'Nordic Basics', 'Flipkart', 'Rs.899'],
]
const EXPECTED = [
  { itemId: 'ITEM-01', product: 'Cushion Cover', brand: 'Natura Casa', platform: 'Amazon India', basePrice: 1299 },
  { itemId: 'ITEM-02', product: 'Bed Sheet Set', brand: 'Natura Casa', platform: 'Flipkart', basePrice: 849 },
  { itemId: 'ITEM-03', product: 'Wall Shelf', brand: 'LivSpace Pro', platform: 'Amazon India', basePrice: 599 },
  { itemId: 'ITEM-04', product: 'Ceramic Vase', brand: 'LivSpace Pro', platform: 'Noon', basePrice: 2499 },
  { itemId: 'ITEM-05', product: 'Cutting Board', brand: 'Nordic Basics', platform: 'Amazon India', basePrice: 449 },
  { itemId: 'ITEM-06', product: 'Desk Organiser', brand: 'Nordic Basics', platform: 'Flipkart', basePrice: 899 },
]

/** The brief's sample: order line, header, separator, then rows. */
function briefPage(line, rows = ROWS) {
  return [
    { str: 'Order #OP-9921 | Date: 15 Jan 2025', x: 50, y: 760, width: 204, page: 1 },
    ...line(HEADER, 730),
    { str: '-'.repeat(70), x: 50, y: 715, width: 420, page: 1 },
    ...rows.flatMap((row, i) => line(row, 700 - i * 20)),
  ]
}

describe('reading the brief cart', () => {
  it('one piece of text per cell', () => {
    expect(cartFromTextItems(briefPage(cellLine))).toEqual({ data: EXPECTED, errors: [] })
  })

  it('one piece of text per line, padded with spaces', () => {
    expect(cartFromTextItems(briefPage(textLine))).toEqual({ data: EXPECTED, errors: [] })
  })

  it('keeps multi-word names together ("Natura Casa", "Amazon India")', () => {
    const { data } = cartFromTextItems(briefPage(textLine))
    expect(data[0]).toMatchObject({ brand: 'Natura Casa', platform: 'Amazon India' })
  })

  it('keeps paise in a price', () => {
    const { data } = cartFromTextItems(briefPage(cellLine, [['Mug', 'Natura Casa', 'Noon', 'Rs.449.50']]))
    expect(data[0].basePrice).toBe(449.5)
  })
})

describe('malformed rows', () => {
  it('skips a bad row, keeps the rest, and says which row and why', () => {
    const rows = ROWS.map((r, i) => (i === 2 ? ['Wall Shelf', 'LivSpace Pro', 'Amazon India', 'abc'] : r))
    const { data, errors } = cartFromTextItems(briefPage(cellLine, rows))
    expect(data.map((d) => d.product)).toEqual(['Cushion Cover', 'Bed Sheet Set', 'Ceramic Vase', 'Cutting Board', 'Desk Organiser'])
    expect(errors).toHaveLength(1)
    expect(errors[0]).toMatch(/^Row 3: base_price "abc" is not a valid number/)
    expect(errors[0]).toContain('Wall Shelf LivSpace Pro Amazon India abc')
  })

  it('reports a row with an empty cell', () => {
    const rows = [['Wall Shelf', '', 'Amazon India', 'Rs.599']]
    const { data, errors } = cartFromTextItems(briefPage(cellLine, rows))
    expect(data).toEqual([])
    expect(errors[0]).toMatch(/^Row 1: missing brand/)
  })

  it('returns no items when every row is bad, so the current cart is kept', () => {
    const rows = ROWS.map((r) => [r[0], r[1], r[2], 'free'])
    const { data, errors } = cartFromTextItems(briefPage(cellLine, rows))
    expect(data).toEqual([])
    expect(errors).toHaveLength(6)
  })
})

describe('file layout problems', () => {
  it('reports a missing header', () => {
    const items = [...cellLine(['Item', 'Maker', 'Store', 'Cost'], 730), ...cellLine(ROWS[0], 700)]
    const { data, errors } = cartFromTextItems(items)
    expect(data).toEqual([])
    expect(errors[0]).toMatch(/No table header found/)
  })

  it('reports a header with no rows', () => {
    expect(cartFromTextItems(cellLine(HEADER, 730)).errors).toEqual(['The table has a header but no item rows.'])
  })

  it('ignores a total line', () => {
    const items = [...briefPage(cellLine), ...cellLine(['Total', '', '', 'Rs.5,932'], 560)]
    expect(cartFromTextItems(items)).toEqual({ data: EXPECTED, errors: [] })
  })

  it('reads a second page with a repeated header', () => {
    const page2 = [...cellLine(HEADER, 730, 2), ...cellLine(['Floor Lamp', 'LivSpace Pro', 'Noon', 'Rs.1,500'], 700, 2)]
    const { data, errors } = cartFromTextItems([...briefPage(cellLine), ...page2])
    expect(errors).toEqual([])
    expect(data).toHaveLength(7)
    expect(data[6]).toMatchObject({ itemId: 'ITEM-07', product: 'Floor Lamp', basePrice: 1500 })
  })

  it('treats text a fraction of a point apart vertically as one line', () => {
    const items = [
      ...cellLine(HEADER, 730),
      { str: 'Cushion Cover', x: 50, y: 700, width: 78, page: 1 },
      { str: 'Natura Casa', x: 170, y: 700.8, width: 66, page: 1 },
      { str: 'Amazon India', x: 290, y: 699.5, width: 72, page: 1 },
      { str: 'Rs.1,299', x: 410, y: 700, width: 48, page: 1 },
    ]
    expect(cartFromTextItems(items).data).toEqual([EXPECTED[0]])
  })
})
