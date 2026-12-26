import type { Book } from '../types'
import { detectFormat, openBook } from './open'

const COVER_WIDTH = 480

async function fingerprint(file: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest).slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function shrinkCover(cover: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(cover)
    const scale = Math.min(1, COVER_WIDTH / bitmap.width)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return await new Promise((resolve) => canvas.toBlob((blob) => resolve(blob ?? cover), 'image/jpeg', 0.86))
  } catch {
    return cover
  }
}

export async function importBook(file: File, exists: (id: string) => boolean): Promise<{ book: Book; isNew: boolean }> {
  const id = await fingerprint(file)
  const isNew = !exists(id)
  const format = await detectFormat(file)
  const source = await openBook(file, file.name)
  try {
    const { info } = source
    const sectionLengths: number[] = []
    if (isNew) {
      for (let section = 0; section < source.sectionCount; section++) sectionLengths.push(await source.sectionLength(section))
    }
    const cover = isNew ? await source.coverBlob() : null
    const book: Book = {
      id,
      title: info.title,
      author: info.author,
      description: info.description,
      publisher: info.publisher,
      published: info.published,
      language: info.language,
      subjects: info.subjects,
      cover: cover ? await shrinkCover(cover) : undefined,
      format,
      fileName: file.name,
      size: file.size,
      sectionLengths,
      addedAt: Date.now(),
      wantToRead: false,
      progress: 0,
    }
    return { book, isNew }
  } finally {
    source.close()
  }
}
