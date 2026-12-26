import { expect, test } from 'bun:test'
import { detectFormat } from '../src/books/open'
import { readSectionText } from '../src/epub/text'
import { pdfPageHtml, textLayerHtml, type PdfTextItem } from '../src/pdf/layer'

const item = (str: string, x: number, y: number, size = 10, hasEOL = false): PdfTextItem => ({
  str,
  transform: [size, 0, 0, size, x, y],
  width: str.length * 5,
  fontName: 'f',
  hasEOL,
})

const layer = textLayerHtml(
  [
    item('Big Title', 10, 180, 20, true),
    item('First line', 10, 150),
    item(' ', 60, 150),
    item('ends <here>', 65, 150, 10, true),
    item('and goes on.', 10, 138, 10, true),
    item('New paragraph.', 10, 100),
  ],
  { f: { ascent: 0.8, fontFamily: 'serif' } },
  { transform: [2, 0, 0, -2, 0, 400], scale: 2 },
  (text) => text.length * 8,
)

test('PDF text keeps words, lines and paragraphs apart', () => {
  const html = pdfPageHtml({ width: 400, height: 400, image: '', layer, links: [] })
  const { text, blocks } = readSectionText(new DOMParser().parseFromString(html, 'text/html'))
  expect(blocks.map((block) => text.slice(block.start, block.end).trim())).toEqual([
    'Big Title',
    'First line ends <here> and goes on.',
    'New paragraph.',
  ])
})

test('PDF text is placed over the page image', () => {
  expect(layer).toContain('left:20px;top:84px;font:20px/1 serif;transform:rotate(0deg) scaleX(1.25)')
})

test('page links and the image are part of the page', () => {
  const html = pdfPageHtml({
    width: 10,
    height: 10,
    image: 'blob:page',
    layer: '',
    links: [{ href: 'https://a.b/?x="1"', rect: { left: 1, top: 2, width: 3, height: 4 } }],
  })
  const doc = new DOMParser().parseFromString(html, 'text/html')
  expect(doc.querySelector('img[data-page-image]')?.getAttribute('src')).toBe('blob:page')
  expect(doc.querySelector('a')?.getAttribute('href')).toBe('https://a.b/?x="1"')
})

test('tells PDF and EPUB files apart by content', async () => {
  expect(await detectFormat(new Blob(['%PDF-1.7\n']))).toBe('pdf')
  expect(await detectFormat(new Blob(['PK\u0003\u0004']))).toBe('epub')
})
