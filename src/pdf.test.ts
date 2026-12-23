import { expect, it, vi } from 'vitest'

vi.unmock('./pdf')
const options = vi.hoisted(() => ({ workerSrc: '' }))
const getDocument = vi.hoisted(() => vi.fn())
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: options, getDocument }))

it('tells the PDF reader where its worker is before opening a report', async () => {
  let workerWhenOpened = ''
  getDocument.mockImplementation(() => { workerWhenOpened = options.workerSrc; return { promise: Promise.resolve('the report') } })
  const { loadPdf } = await import('./pdf')
  await expect(loadPdf('/api/v1/reports/r1/file')).resolves.toBe('the report')
  expect(workerWhenOpened).toContain('pdf.worker')
  expect(getDocument).toHaveBeenCalledWith({ url: '/api/v1/reports/r1/file', withCredentials: true })
})
