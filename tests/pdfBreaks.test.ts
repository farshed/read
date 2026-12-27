import { expect, test } from 'bun:test'
import { JSDOM } from 'jsdom'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { preparePageBreaks, wordLines } from '../src/pdf/breaks'
import { createPdf } from '../src/pdf/write'

test('PDF pagination translates publisher page rules, including print and inline styles', () => {
  const { document } = new JSDOM(`
    <style>
      h1 { page-break-after: always }
      section { break-before: page; break-inside: avoid-page }
      @media print { .part { break-before: right; font-size: 80pt } }
    </style>
    <h1>First</h1><section>Two</section><p class="part">Three</p>
    <p style="page-break-after: always !important">Four</p><p>Five</p>
  `).window
  preparePageBreaks(document)
  expect(document.querySelector('h1')!.style.breakAfter).toBe('column')
  expect(document.querySelector('section')!.style.breakBefore).toBe('column')
  expect(document.querySelector('section')!.style.breakInside).toBe('avoid-column')
  const [part, inline, normal] = document.querySelectorAll('p')
  expect(part.style.breakBefore).toBe('column')
  expect(part.style.fontSize).toBe('')
  expect(inline.style.breakAfter).toBe('column')
  expect(inline.style.getPropertyPriority('break-after')).toBe('important')
  expect(normal.style.breakBefore).toBe('')
})

test('print page references leave sentences and manual line breaks intact', () => {
  const { document } = new JSDOM(`
    <p>We walked <span epub:type="pagebreak" id="p2"></span>all the way
    <a role="doc-pagebreak" id="p3" aria-label="Page 3"></a>home.<br>Next line.</p>
    <span role="doc-pagebreak" hidden></span><p>Next paragraph.</p>
  `).window
  const original = document.body.innerHTML
  preparePageBreaks(document)
  expect(document.body.innerHTML).toBe(original)
})

test('inline references stay inline while explicit chapter breaks still apply', () => {
  const { document } = new JSDOM(`
    <style>@media print { .page { page-break-before: always } }</style>
    <p>In the <span class="page" role="doc-pagebreak"></span>middle.</p>
    <h2 class="page">Next chapter</h2>
  `).window
  preparePageBreaks(document)
  const marker = document.querySelector('span')!
  expect(document.defaultView!.getComputedStyle(marker).display).toBe('inline')
  expect(marker.style.breakBefore).toBe('')
  expect(document.querySelector('h2')!.style.breakBefore).toBe('column')
})

const first = { left: 400, top: 60, width: 60, height: 20 }
const dash = { left: 460, top: 60, width: 6, height: 20 }
const second = { left: 60, top: 88, width: 90, height: 20 }
const wrap = (at: number) => (start: number, end: number) =>
  end <= at ? [first] : start >= at ? [second] : [first, dash, second]

test('automatic hyphens follow the measured wrap and include the browser hyphen box once', () => {
  const lines = wordLines('extraordinary', '', 'auto', wrap(5))
  expect(lines).toEqual([
    { text: 'extra-', box: { ...first, width: 66 }, hyphen: true },
    { text: 'ordinary', box: second, hyphen: false },
  ])
})

test('soft hyphens are printed only when used and existing dashes are not doubled', () => {
  expect(wordLines('ex\u00adample', '', 'manual', () => [first])).toEqual([{ text: 'example', box: first, hyphen: false }])
  const lines = wordLines('ex\u00adample', '', 'manual', wrap(3))
  expect(lines.map(({ text, hyphen }) => [text, hyphen])).toEqual([['ex-', true], ['ample', false]])
  expect(wordLines('ex\u00ad', 'a', 'manual', () => [first])[0].hyphen).toBe(true)
  expect(wordLines('well-known', '', 'auto', wrap(5))[0].hyphen).toBe(false)
  expect(wordLines('longword', '', 'none', wrap(4))[0].hyphen).toBe(false)
  expect(wordLines('日本語', '', 'auto', wrap(1))[0].hyphen).toBe(false)
})

test('a word split across PDF pages keeps its hyphen on the first page only', async () => {
  const font = await Bun.file('src/fonts/canela/CanelaText-Regular.woff2').bytes()
  const style = {
    css: 'normal 400 160px "Canela Text"', size: 18, color: '#100d0a', spacing: 0, stroke: 0, underline: false,
    url: 'data:font/woff2;base64,' + Buffer.from(font).toString('base64'),
  }
  const pdf = await createPdf('Breaks', 'Author')
  for (const [value, next] of [['extra', 'o'], ['ordinary', '']]) {
    const words = wordLines(value, next, 'auto', () => [first]).map(({ text, box }) => ({
      text, style, left: box.left, width: box.width, baseline: 80,
    }))
    await pdf.addPage({ width: 600, height: 860, background: '#ffffff', words, images: [], fills: [] })
  }
  const task = getDocument({ data: await (await pdf.save()).arrayBuffer() })
  try {
    const doc = await task.promise
    const pages = []
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      pages.push(content.items.map((item) => 'str' in item ? item.str : '').join(''))
    }
    expect(pages).toEqual(['extra-', 'ordinary'])
  } finally {
    await task.destroy()
  }
})
