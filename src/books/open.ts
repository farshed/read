import type { BookFormat } from '../types'
import { EpubBook } from '../epub/book'
import type { BookSource } from './source'

export async function detectFormat(file: Blob): Promise<BookFormat> {
  const start = new TextDecoder('latin1').decode(await file.slice(0, 1024).arrayBuffer())
  return start.includes('%PDF-') ? 'pdf' : 'epub'
}

export async function openBook(file: Blob, fileName: string): Promise<BookSource> {
  if ((await detectFormat(file)) === 'epub') return EpubBook.open(file)
  const { PdfBook } = await import('../pdf/pdfBook')
  return PdfBook.open(file, fileName)
}
