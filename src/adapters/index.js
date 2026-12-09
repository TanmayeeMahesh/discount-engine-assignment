/**
 * Cart input registry.
 *
 * Each entry turns one file format into { data: CartItem[], errors: string[] }.
 * Every reader ends in the same validateCartRow(), so the engine never knows
 * which format a cart came from.
 *
 * To add an input format: write an adapter that returns { data, errors }, then add
 * one entry here. The uploader's accepted file types come from this list, and
 * nothing in src/engine/ changes.
 */

import { parseCartCSV } from '../engine/csvParser.js'
import { readCartPdf, MAX_PDF_BYTES } from './pdf/readCartPdf.js'
import { loadPdfjs } from './pdf/loadPdfjs.js'

const CART_READERS = [
  {
    extension: '.csv',
    read: async (file) => parseCartCSV(await file.text()),
  },
  {
    extension: '.pdf',
    maxBytes: MAX_PDF_BYTES,
    read: async (file) => readCartPdf(new Uint8Array(await file.arrayBuffer()), await loadPdfjs()),
  },
]

/** For the file input's accept attribute, e.g. ".csv,.pdf". */
export const CART_ACCEPT = CART_READERS.map((r) => r.extension).join(',')

/** "CSV or PDF", for labels. */
export const CART_FORMATS = CART_READERS.map((r) => r.extension.slice(1).toUpperCase()).join(' or ')

const extensionOf = (name) => {
  const dot = name.lastIndexOf('.')
  return dot === -1 ? '' : name.slice(dot).toLowerCase()
}

/** File -> { data, errors }. Never throws; an unreadable file returns no items, so the current cart is kept. */
export async function readCartFile(file, readers = CART_READERS) {
  const reader = readers.find((r) => r.extension === extensionOf(file.name))
  if (!reader) {
    return { data: [], errors: [`${file.name} isn't a supported cart file. Upload a ${readers.map((r) => r.extension).join(' or ')} file.`] }
  }
  if (reader.maxBytes && file.size > reader.maxBytes) {
    return { data: [], errors: [`${file.name} is larger than ${Math.round(reader.maxBytes / 1024 / 1024)} MB.`] }
  }
  try {
    return await reader.read(file)
  } catch (err) {
    console.error(`[cart] reading ${file.name} failed`, err)
    return { data: [], errors: [`Couldn't read ${file.name}. Please try again.`] }
  }
}
