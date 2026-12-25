import { BookOpenText, Copy, MessageSquareText, Search, Trash2, Volume2 } from 'lucide-react'
import { HIGHLIGHT_COLORS } from '../engine/types'
import type { Highlight, HighlightColor } from '../types'
import { FloatingCard } from './FloatingCard'

interface MarkCardProps {
  rect: DOMRect
  highlight?: Highlight
  editingNote: boolean
  onColor: (color: HighlightColor) => void
  onNote: () => void
  onNoteChange: (note: string) => void
  onRemove: () => void
  onCopy: () => void
  onLookUp: () => void
  onSearch: () => void
  onSpeak: () => void
}

export function MarkCard(props: MarkCardProps) {
  const { rect, highlight, editingNote } = props
  return (
    <FloatingCard rect={rect} className="mark-card" label={highlight ? 'Highlight' : 'Selected text'}>
      <div className="mark-colors">
        {HIGHLIGHT_COLORS.map((color) => (
          <button
            key={color}
            className="color-dot"
            data-color={color}
            aria-pressed={highlight?.color === color}
            aria-label={color === 'underline' ? 'Underline' : `Highlight ${color}`}
            onClick={() => props.onColor(color)}
          >
            {color === 'underline' && 'A'}
          </button>
        ))}
        {highlight && (
          <button className="icon-button small" onClick={props.onRemove} aria-label="Remove highlight" title="Remove highlight">
            <Trash2 />
          </button>
        )}
      </div>
      {highlight && (editingNote || highlight.note) && (
        <textarea
          key={highlight.id}
          defaultValue={highlight.note}
          placeholder="Add a note"
          aria-label="Note"
          autoFocus={editingNote}
          onChange={(event) => props.onNoteChange(event.target.value)}
        />
      )}
      <div className="mark-actions">
        {!(highlight && (editingNote || highlight.note)) && (
          <button onClick={props.onNote}>
            <MessageSquareText /> Note
          </button>
        )}
        <button onClick={props.onCopy}>
          <Copy /> Copy
        </button>
        <button onClick={props.onLookUp}>
          <BookOpenText /> Look Up
        </button>
        <button onClick={props.onSearch}>
          <Search /> Search
        </button>
        <button onClick={props.onSpeak}>
          <Volume2 /> Speak
        </button>
      </div>
    </FloatingCard>
  )
}
