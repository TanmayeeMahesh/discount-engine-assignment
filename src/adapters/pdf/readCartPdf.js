/**
 * readCartPdf.js
 *
 * PDF cart adapter: PDF bytes -> positioned text (pdf.js) -> cart items
 * (cartFromTextItems.js) -> the shared validateCartRow.
 *
 * pdf.js is passed in rather than imported, so the browser can load it lazily
 * (only when a PDF is uploaded) and tests can use its Node build.
 *
 * Every file-level problem gets its own message. There is deliberately no OCR and
 * no LLM fallback: a model reading prices off an image could invent one.
 */

import { cartFromTextItems } from './cartFromTextItems.js'

export const MAX_PDF_BYTES = 5 * 1024 * 1024
export const MAX_PDF_PAGES = 10

class PdfReadError extends Error {}

/** A PDF starts with "%PDF-" within its first 1024 bytes. */
function looksLikePdf(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024))
  return head.includes('%PDF-')
}

/** Returns { task, doc }. The task, not the document, is what frees pdf.js resources (pdf.js 6). */
async function openDocument(bytes, pdfjs) {
  // isEvalSupported: false stops pdf.js compiling code from font data, a
  // hardening step for files from unknown sources.
  const task = pdfjs.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 })
  try {
    return { task, doc: await task.promise }
  } catch (err) {
    await task.destroy()
    if (err?.name === 'PasswordException') throw new PdfReadError('This PDF is password-protected. Please upload an unlocked copy.')
    throw new PdfReadError("This file couldn't be read as a PDF. It may be damaged.")
  }
}

/** Returns [{ str, x, y, width, page }] for every non-blank piece of text. */
export async function extractTextItems(bytes, pdfjs) {
  if (bytes.length > MAX_PDF_BYTES) throw new PdfReadError('This PDF is larger than 5 MB.')
  if (!looksLikePdf(bytes)) throw new PdfReadError("This file isn't a PDF.")

  const { task, doc } = await openDocument(bytes, pdfjs)
  try {
    if (doc.numPages > MAX_PDF_PAGES) throw new PdfReadError(`This PDF has ${doc.numPages} pages; a cart can have at most ${MAX_PDF_PAGES}.`)
    const items = []
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      for (const item of content.items) {
        if (typeof item.str !== 'string' || item.str.trim() === '') continue
        items.push({ str: item.str, x: item.transform[4], y: item.transform[5], width: item.width, page })
      }
    }
    if (items.length === 0) throw new PdfReadError('This PDF has no selectable text. It may be a scan; please upload a PDF with real text.')
    return items
  } finally {
    await task.destroy()
  }
}

/** PDF bytes -> { data, errors }, never throws. A file-level problem returns no items, so the current cart is kept. */
export async function readCartPdf(bytes, pdfjs) {
  try {
    return cartFromTextItems(await extractTextItems(bytes, pdfjs))
  } catch (err) {
    if (err instanceof PdfReadError) return { data: [], errors: [err.message] }
    // Unexpected: keep the user message plain, but leave the cause in the console.
    console.error('[pdf] unexpected error while reading the cart PDF', err)
    return { data: [], errors: ["This PDF couldn't be read."] }
  }
}
