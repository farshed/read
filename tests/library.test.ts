import { expect, test } from 'bun:test'
import { pairPages } from '../src/engine/fixed'
import { currentStreak } from '../src/library/goals'

test('pairs fixed pages into spreads', () => {
  const none = [undefined, undefined, undefined, undefined]
  expect(pairPages(none, false)).toEqual([[0], [1, 2], [3]])
  expect(pairPages(['center', 'left', 'right'], false)).toEqual([[0], [1, 2]])
  expect(pairPages(['left', 'right', 'left', 'left'], false)).toEqual([[0, 1], [2], [3]])
})

test('counts the reading streak', () => {
  const today = new Date(2026, 2, 1)
  const days = [
    { date: '2026-02-27', seconds: 400 },
    { date: '2026-02-28', seconds: 300 },
    { date: '2026-03-01', seconds: 10 },
  ]
  expect(currentStreak(days, 300, today)).toBe(2)
  expect(currentStreak([...days, { date: '2026-02-25', seconds: 900 }], 300, today)).toBe(2)
  expect(currentStreak(days, 350, today)).toBe(0)
})
