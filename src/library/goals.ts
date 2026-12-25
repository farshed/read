import type { ReadingDay } from '../types'

export function dayKey(date = new Date()) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function dayBefore(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - days)
}

export function currentStreak(days: ReadingDay[], goalSeconds: number, today = new Date()): number {
  const reached = new Set(days.filter((day) => day.seconds >= goalSeconds).map((day) => day.date))
  let streak = 0
  let offset = reached.has(dayKey(today)) ? 0 : 1
  while (reached.has(dayKey(dayBefore(today, offset)))) {
    streak++
    offset++
  }
  return streak
}

export function formatMinutes(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
