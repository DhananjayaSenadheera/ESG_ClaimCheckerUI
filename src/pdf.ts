import type { PDFDocumentProxy } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

export type Pdf = PDFDocumentProxy

/** Opens a report PDF the API serves (same origin, with the session cookie). The PDF reader itself is fetched only here. */
export async function loadPdf(url: string): Promise<Pdf> {
  const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist')
  GlobalWorkerOptions.workerSrc = workerUrl
  return getDocument({ url, withCredentials: true }).promise
}

/** Renders in progress, by canvas: a new render of the same canvas cancels the old one (pdf.js refuses two at once). */
const running = new WeakMap<HTMLCanvasElement, { cancel: () => void }>()

/** Draws one page into the canvas at the given CSS width, sharp on high-density screens. */
export async function renderPage(pdf: Pdf, page: number, canvas: HTMLCanvasElement, width: number): Promise<void> {
  running.get(canvas)?.cancel()
  const p = await pdf.getPage(page)
  const base = p.getViewport({ scale: 1 })
  const ratio = window.devicePixelRatio || 1
  const viewport = p.getViewport({ scale: (width / base.width) * ratio })
  // Draw off-screen first, so the page on screen never goes blank while zooming.
  const off = document.createElement('canvas')
  off.width = Math.floor(viewport.width)
  off.height = Math.floor(viewport.height)
  const task = p.render({ canvas: off, viewport })
  running.set(canvas, task)
  try {
    await task.promise
  } finally {
    if (running.get(canvas) === task) running.delete(canvas)
  }
  canvas.width = off.width
  canvas.height = off.height
  canvas.style.width = `${width}px`
  canvas.style.height = `${Math.floor(viewport.height / ratio)}px`
  canvas.getContext('2d')?.drawImage(off, 0, 0)
}
