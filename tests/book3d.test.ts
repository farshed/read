import { expect, test } from 'bun:test'
import { COLUMNS, POINTS, ROWS, progressFromPointer, restHeight, writeRestingPage, writeSheet } from '../src/book3d/curve'
import { serializeForSvg } from '../src/book3d/raster'

const shape = { width: 1, height: 1.4, base: 0.02, leftStack: 0.03, rightStack: 0.1, grip: 1 }

function sheetAt(progress: number) {
  const positions = new Float32Array(POINTS * 3)
  writeSheet(positions, { ...shape, progress })
  return positions
}

test('a turning page starts and ends flat on the stacks', () => {
  for (const [progress, side, stack] of [
    [0, 'right', shape.rightStack],
    [1, 'left', shape.leftStack],
  ] as const) {
    const sheet = sheetAt(progress)
    const direction = side === 'right' ? 1 : -1
    for (let column = 0; column <= COLUMNS; column++) {
      const distance = column / COLUMNS
      expect(sheet[column * 3]).toBeCloseTo(direction * distance, 4)
      expect(sheet[column * 3 + 2]).toBeCloseTo(shape.base + restHeight(distance, stack) + 0.003, 4)
    }
  }
})

test('a turning page never sinks into the desk', () => {
  for (let progress = 0; progress <= 1; progress += 0.05) {
    const sheet = sheetAt(progress)
    for (let point = 0; point < POINTS; point++) expect(sheet[point * 3 + 2]).toBeGreaterThan(shape.base)
  }
})

test('resting pages run left to right with the spine at zero', () => {
  const left = new Float32Array(POINTS * 3)
  writeRestingPage(left, 'left', 1, 1.4, 0, 0.05)
  expect(left[0]).toBe(-1)
  expect(left[COLUMNS * 3]).toBeCloseTo(0)
  expect(left[ROWS * (COLUMNS + 1) * 3 + 1]).toBeCloseTo(0.7)
})

test('pointer position maps to page progress', () => {
  expect(progressFromPointer(2, 1)).toBe(0)
  expect(progressFromPointer(0, 1)).toBeCloseTo(0.5)
  expect(progressFromPointer(-1, 1)).toBeCloseTo(1)
})

test('page markup becomes well formed XML', () => {
  const doc = new DOMParser().parseFromString(
    `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="x"><head><meta charset="utf-8"><style>p > a { color: red }</style></head>
<body epub:type="chapter"><!-- a -- b --><p "odd" class="x">One<br>two &amp; three<o:p>four</o:p></p>
<svg viewBox="0 0 1 1"><image xlink:href="blob:x"/></svg></body></html>`,
    'text/html',
  )
  const markup = serializeForSvg(doc.documentElement)
  const parsed = new DOMParser().parseFromString(markup, 'application/xml')
  expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)
  expect(parsed.documentElement.textContent).toContain('two & threefour')
  const image = parsed.getElementsByTagNameNS('*', 'image')[0]
  expect(image.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe('blob:x')
})
