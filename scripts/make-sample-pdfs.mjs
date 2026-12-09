// Generates demo cart PDFs in sample-data/ from readable text, using the same
// helper as the tests. Run: node scripts/make-sample-pdfs.mjs
import { writeFileSync } from 'node:fs'
import { makePdf } from '../tests/pdf/makePdf.js'

const pad = (cells) => cells.map((c, i) => (i < cells.length - 1 ? c.padEnd(16) : c)).join('')

const ROWS = [
  ['Cushion Cover', 'Natura Casa', 'Amazon India', 'Rs.1,299'],
  ['Bed Sheet Set', 'Natura Casa', 'Flipkart', 'Rs.849'],
  ['Wall Shelf', 'LivSpace Pro', 'Amazon India', 'Rs.599'],
  ['Ceramic Vase', 'LivSpace Pro', 'Noon', 'Rs.2,499'],
  ['Cutting Board', 'Nordic Basics', 'Amazon India', 'Rs.449'],
  ['Desk Organiser', 'Nordic Basics', 'Flipkart', 'Rs.899'],
]

const page = (rows) => [
  { x: 50, y: 760, text: 'Order #OP-9921 | Date: 15 Jan 2025' },
  { x: 50, y: 730, text: pad(['Product', 'Brand', 'Platform', 'Base Price']) },
  { x: 50, y: 715, text: '-'.repeat(60) },
  ...rows.map((row, i) => ({ x: 50, y: 700 - i * 20, text: pad(row) })),
]

const samples = {
  // Row 3 has no price and row 5 has "TBD": 4 items load, 2 rows are reported.
  'cart-malformed-rows.pdf': page(ROWS.map((r, i) => (i === 2 ? [r[0], r[1], r[2], ''] : i === 4 ? [r[0], r[1], r[2], 'TBD'] : r))),
  // Two items totalling Rs.3,999: just below the Rs.4,000 cart offer.
  'cart-just-below-threshold.pdf': page([
    ['Ceramic Vase', 'LivSpace Pro', 'Noon', 'Rs.2,499'],
    ['Floor Lamp', 'LivSpace Pro', 'Noon', 'Rs.1,500'],
  ]),
}

for (const [name, lines] of Object.entries(samples)) {
  writeFileSync(new URL(`../sample-data/${name}`, import.meta.url), makePdf([lines]))
  console.log(`wrote sample-data/${name}`)
}
