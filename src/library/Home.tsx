import { ChevronRight, MoreHorizontal } from 'lucide-react'
import { hrefOf, type LibraryFilter } from '../route'
import { useLibrary } from '../store/library'
import { useSettings } from '../store/settings'
import type { Book } from '../types'
import { BookContextMenu, BookDropdown } from './BookMenu'
import { Cover } from './Cover'
import { EmptyLibrary } from './EmptyLibrary'
import { currentStreak, dayBefore, dayKey, formatMinutes } from './goals'
import { openDialog } from './dialogStore'
import { lastUsed } from './sort'

export function Home() {
  const books = useLibrary((state) => state.books)
  if (!books.length) return <EmptyLibrary />

  const byRecent = [...books].sort((a, b) => lastUsed(b) - lastUsed(a))
  const reading = byRecent.filter((book) => book.openedAt && !book.finishedAt)
  const wanted = byRecent.filter((book) => book.wantToRead)
  const fresh = byRecent.filter((book) => !book.openedAt && !book.finishedAt && !book.wantToRead)
  const finished = byRecent.filter((book) => book.finishedAt)

  return (
    <div className="home">
      <h1>Home</h1>
      {reading.length > 0 && (
        <section>
          <ShelfTitle title="Continue" filter="reading" />
          <ul className="continue-row">
            {reading.slice(0, 8).map((book) => (
              <ContinueCard key={book.id} book={book} />
            ))}
          </ul>
        </section>
      )}
      <CoverRow title="Want to Read" filter="want" books={wanted} />
      <CoverRow title="Recently Added" filter="all" books={fresh} />
      <ReadingGoals />
      <CoverRow title="Previous" filter="finished" books={finished} />
    </div>
  )
}

function ShelfTitle({ title, filter }: { title: string; filter: LibraryFilter }) {
  return (
    <h2>
      <a href={hrefOf({ name: 'library', filter })}>
        {title} <ChevronRight />
      </a>
    </h2>
  )
}

function ContinueCard({ book }: { book: Book }) {
  return (
    <BookContextMenu books={[book]}>
      <li className="continue-card">
        <a href={hrefOf({ name: 'book', id: book.id })}>
          <Cover book={book} />
          <span className="continue-text">
            <strong>{book.title}</strong>
            <span>{book.author}</span>
            <span className="continue-progress">
              <progress value={book.progress} max={1} />
              {Math.round(book.progress * 100)}%
            </span>
          </span>
        </a>
        <BookDropdown books={[book]}>
          <button className="icon-button small" aria-label={`Options for ${book.title}`}>
            <MoreHorizontal />
          </button>
        </BookDropdown>
      </li>
    </BookContextMenu>
  )
}

function CoverRow({ title, filter, books }: { title: string; filter: LibraryFilter; books: Book[] }) {
  if (!books.length) return null
  return (
    <section>
      <ShelfTitle title={title} filter={filter} />
      <ul className="cover-row">
        {books.slice(0, 12).map((book) => (
          <BookContextMenu key={book.id} books={[book]}>
            <li>
              <a href={hrefOf({ name: 'book', id: book.id })} aria-label={`${book.title} by ${book.author}`}>
                <Cover book={book} />
              </a>
            </li>
          </BookContextMenu>
        ))}
      </ul>
    </section>
  )
}

const RADIUS = 88
const ARC = Math.PI * RADIUS

function ReadingGoals() {
  const days = useLibrary((state) => state.days)
  const books = useLibrary((state) => state.books)
  const { dailyGoalMinutes, yearlyGoalBooks } = useSettings()
  const goal = dailyGoalMinutes * 60
  const now = new Date()
  const secondsOn = (key: string) => days.find((day) => day.date === key)?.seconds ?? 0
  const today = secondsOn(dayKey(now))
  const streak = currentStreak(days, goal, now)
  const finished = books.filter((book) => book.finishedAt && new Date(book.finishedAt).getFullYear() === now.getFullYear())
  const week = Array.from({ length: 7 }, (_, index) => dayBefore(now, 6 - index))
  const slots = Math.min(12, Math.max(yearlyGoalBooks, finished.length))

  return (
    <section className="goals">
      <h2>
        Reading Goals
        <button className="button" onClick={() => openDialog({ kind: 'goals' })}>
          Change Goals
        </button>
      </h2>
      <div className="goal-cards">
        <div className="goal-card">
          <h3>Today’s Reading</h3>
          <div className="goal-arc">
            <svg viewBox="0 0 200 108" aria-hidden="true">
              <path d="M12 100a88 88 0 0 1 176 0" className="arc-track" />
              <path
                d="M12 100a88 88 0 0 1 176 0"
                className="arc-value"
                strokeDasharray={`${ARC * Math.min(1, today / goal)} ${ARC * 2}`}
              />
            </svg>
            <strong>{formatMinutes(today)}</strong>
          </div>
          <p>of your {dailyGoalMinutes}-minute goal</p>
          <ol className="week">
            {week.map((date) => {
              const seconds = secondsOn(dayKey(date))
              return (
                <li key={dayKey(date)} data-done={seconds >= goal || undefined} title={`${formatMinutes(seconds)} min`}>
                  {date.toLocaleDateString(undefined, { weekday: 'narrow' })}
                </li>
              )
            })}
          </ol>
          <p>{streak ? `${streak}-day streak` : 'Reach your goal to start a streak'}</p>
        </div>
        <div className="goal-card">
          <h3>Books Read This Year</h3>
          <ol className="year-books">
            {Array.from({ length: slots }, (_, index) => (
              <li key={index}>{finished[index] ? <Cover book={finished[index]} /> : index + 1}</li>
            ))}
          </ol>
          <p>
            {finished.length} of {yearlyGoalBooks} books
          </p>
        </div>
      </div>
    </section>
  )
}
