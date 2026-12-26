import { toast } from 'sonner'
import { useLibrary } from '../store/library'

const BOOK_TYPES = ['application/epub+zip', 'application/pdf']

export async function importBooks(files: File[], collectionId?: string) {
  const books = files.filter((file) => /\.(epub|pdf)$/i.test(file.name) || BOOK_TYPES.includes(file.type))
  if (!books.length) {
    toast.error('Only EPUB and PDF files can be added.')
    return
  }
  const { importFiles, addToCollection } = useLibrary.getState()
  const { added, duplicates, failed } = await importFiles(books)
  if (collectionId && added.length) await addToCollection(collectionId, added.map((book) => book.id))
  if (added.length) toast.success(added.length === 1 ? `Added “${added[0].title}”` : `Added ${added.length} books`)
  if (duplicates.length) {
    toast.info(duplicates.length === 1 ? 'That book is already in your library.' : `${duplicates.length} books were already in your library.`)
  }
  for (const { name, reason } of failed) toast.error(`Could not add ${name}`, { description: reason })
}

export function pickBooks(collectionId?: string) {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = true
  input.accept = ['.epub', '.pdf', ...BOOK_TYPES].join(',')
  input.onchange = () => void importBooks(Array.from(input.files ?? []), collectionId)
  input.click()
}
