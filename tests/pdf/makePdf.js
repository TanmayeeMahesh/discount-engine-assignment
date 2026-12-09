/**
 * Test helper: builds a minimal, valid PDF from positioned text, so the PDF tests
 * need no binary fixture files. Uses the built-in Courier font (monospace, 10pt).
 *
 * makePdf([[{ x, y, text }, ...], ...]) -> Uint8Array, one inner array per page.
 * ASCII text only.
 */

const escapePdfText = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`)

export function makePdf(pages) {
  const objects = []
  const add = (body) => objects.push(body) // returns the new object's number (1-based)

  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>')
  const pagesId = add('') // filled in once the pages exist
  const pageIds = pages.map((items) => {
    const content = items.map(({ x, y, text }) => `BT /F1 10 Tf ${x} ${y} Td (${escapePdfText(text)}) Tj ET`).join('\n')
    const contentId = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    return add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    )
  })
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`)

  let out = '%PDF-1.4\n'
  const offsets = objects.map((body, i) => {
    const offset = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xrefAt = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return new TextEncoder().encode(out)
}
