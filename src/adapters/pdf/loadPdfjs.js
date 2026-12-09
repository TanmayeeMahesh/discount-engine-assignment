/**
 * loadPdfjs.js
 *
 * Loads pdf.js in the browser only when a PDF is uploaded, so the ~1 MB library
 * never slows down the first page load. The worker parses the PDF off the main
 * thread; Vite's ?url import gives its bundled address.
 */

let pdfjsPromise = null

export function loadPdfjs() {
  pdfjsPromise ??= Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]).then(([pdfjs, worker]) => {
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default
    return pdfjs
  }).catch((err) => {
    pdfjsPromise = null // let the next upload try again
    throw err
  })
  return pdfjsPromise
}
