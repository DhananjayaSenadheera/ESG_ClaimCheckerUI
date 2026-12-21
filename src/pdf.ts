import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

GlobalWorkerOptions.workerSrc = workerUrl

export type Pdf = PDFDocumentProxy

/** Opens a report PDF the API serves (same origin, with the session cookie). */
export const loadPdf = (url: string): Promise<Pdf> => getDocument({ url, withCredentials: true }).promise

/** Draws one page into the canvas at the given CSS width, sharp on high-density screens. */
export async function renderPage(pdf: Pdf, page: number, canvas: HTMLCanvasElement, width: number): Promise<void> {
  const p = await pdf.getPage(page)
  const base = p.getViewport({ scale: 1 })
  const ratio = window.devicePixelRatio || 1
  const viewport = p.getViewport({ scale: (width / base.width) * ratio })
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  canvas.style.width = `${width}px`
  canvas.style.height = `${Math.floor(viewport.height / ratio)}px`
  await p.render({ canvas, viewport }).promise
}
