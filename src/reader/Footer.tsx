import { Undo2 } from 'lucide-react'
import { useState } from 'react'

interface FooterProps {
  page: number
  pagesOnScreen: number
  total: number
  rtl: boolean
  pagesLeft: number | null
  backPage: number | null
  labelOf: (page: number) => string
  onBack: () => void
  onPage: (page: number) => void
}

export function Footer({ page, pagesOnScreen, total, rtl, pagesLeft, backPage, labelOf, onBack, onPage }: FooterProps) {
  const [draft, setDraft] = useState<number | null>(null)
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    if (draft !== page) onPage(draft)
  }
  const left =
    pagesLeft === null ? '' : pagesLeft <= 0 ? 'Last page in chapter' : pagesLeft === 1 ? '1 page left in chapter' : `${pagesLeft} pages left in chapter`

  return (
    <footer className="reader-footer">
      <div className="page-numbers" data-pages={pagesOnScreen} style={{ flexDirection: rtl ? 'row-reverse' : undefined }}>
        <span>{pagesOnScreen === 1 ? `${page} of ${total}` : page}</span>
        {pagesOnScreen === 2 && page < total && <span>{page + 1}</span>}
      </div>
      <div className="footer-tools">
        <span className="footer-side">
          {backPage !== null && (
            <button className="button quiet" onClick={onBack}>
              <Undo2 /> Back to {backPage}
            </button>
          )}
        </span>
        <span className="scrubber">
          {draft !== null && (
            <output>
              <strong>{labelOf(draft)}</strong> Page {draft} of {total}
            </output>
          )}
          <input
            type="range"
            aria-label="Page"
            min={1}
            max={Math.max(1, total)}
            value={draft ?? page}
            onChange={(event) => setDraft(event.target.valueAsNumber)}
            onPointerUp={commit}
            onKeyUp={commit}
            onBlur={commit}
          />
        </span>
        <span className="footer-side end">{left}</span>
      </div>
    </footer>
  )
}
