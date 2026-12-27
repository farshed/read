import { expect, test } from 'bun:test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { EpubBook } from '../src/epub/book'
import { prepareLinks, type PdfTarget } from '../src/pdf/links'
import { createPdf } from '../src/pdf/write'
import { epub3, zip } from './fixture'

const box = { left: 12, top: 40, width: 110, height: 20 }
const page = { width: 600, height: 860, background: '#ffffff', images: [], words: [], fills: [] }

for (const clickable of [true, false]) {
  test(clickable ? 'PDF links preserve web, email and chapter destinations' : 'regular text drops link styling and PDF annotations', async () => {
    const source = await EpubBook.open(await zip(epub3))
    const { body } = new DOMParser().parseFromString(`<p>
      <a href="https://example.org/book(a)?page=2&amp;q=one">Web</a>
      <a href="mailto:author@example.org">Email</a>
      <a href="c2.xhtml#n1"><span style="color:red;text-decoration:underline">Note</span></a>
      <a href="javascript:alert(1)">Invalid</a>
    </p>`, 'text/html')
    const targets = new WeakMap<Element, PdfTarget>()
    prepareLinks(body, source, 0, clickable ? '#224488' : null, targets)
    source.close()
    const span = body.querySelector('span')!
    expect(span.textContent).toBe('Note')
    expect(span.style.textDecoration).toBe(clickable ? 'underline' : 'none')
    expect(span.style.color).toBe(clickable ? 'rgb(34, 68, 136)' : 'inherit')
    const links = Array.from(body.querySelectorAll('a')).flatMap((anchor, index) => {
      const target = targets.get(anchor)
      return target ? [{ ...box, top: box.top + index * 25, target }] : []
    })
    const pdf = await createPdf('Links', 'Ann Author')
    await pdf.addPage({ ...page, section: 0, links })
    await pdf.addPage({ ...page, section: 1 })
    await pdf.addPage({ ...page, section: 1, anchors: [{ id: 'n1', top: 100 }] })
    const task = getDocument({ data: await (await pdf.save()).arrayBuffer() })
    try {
      const doc = await task.promise
      const annotations = await (await doc.getPage(1)).getAnnotations()
      expect(annotations).toHaveLength(clickable ? 3 : 0)
      if (clickable) {
        expect(annotations[0].url).toBe('https://example.org/book(a)?page=2&q=one')
        expect(annotations[0].rect).toEqual([9, 600, 91.5, 615])
        expect(annotations[1].url).toBe('mailto:author@example.org')
        const dest = annotations[2].dest
        expect(await doc.getPageIndex(dest[0])).toBe(2)
        expect(dest[3]).toBe(570)
      }
    } finally {
      await task.destroy()
    }
  })
}
