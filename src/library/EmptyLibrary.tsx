import { BookOpen } from 'lucide-react'
import { pickBooks } from './importer'

export function EmptyLibrary() {
  return (
    <div className="empty">
      <BookOpen />
      <h2>Your library is empty</h2>
      <p>Drop EPUB or PDF files anywhere in this window, or choose them from your computer. They stay in this browser.</p>
      <button className="button primary" onClick={() => pickBooks()}>
        Add Books
      </button>
    </div>
  )
}
