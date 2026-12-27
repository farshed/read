import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createPdf, type PageLayout } from './write'

GlobalWorkerOptions.workerSrc = workerUrl

export async function previewPage(layout: PageLayout, signal: AbortSignal) {
  signal.throwIfAborted()
  const pdf = await createPdf('', '')
  await pdf.addPage(layout)
  const blob = await pdf.save()
  signal.throwIfAborted()
  const standardFontDataUrl = new URL(`${import.meta.env.BASE_URL}pdf/standard_fonts/`, document.baseURI).href
  const task = getDocument({ data: await blob.arrayBuffer(), standardFontDataUrl, useSystemFonts: false })
  try {
    const doc = await task.promise
    signal.throwIfAborted()
    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale: 8 / 3 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport }).promise
    return canvas
  } finally {
    await task.destroy()
  }
}
