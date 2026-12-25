import { describe, expect, test } from 'bun:test'
import { EpubBook } from '../src/epub/book'
import { normalizeUnits } from '../src/epub/css'
import { resolvePath } from '../src/epub/paths'
import { TextIndex, searchText, splitSentences } from '../src/epub/text'
import { epub2, epub3, zip } from './fixture'

describe('EPUB 3', () => {
  test('reads metadata, contents and cover', async () => {
    const book = await EpubBook.open(await zip(epub3))
    expect(book.info.title).toBe('Test & Book')
    expect(book.info.author).toBe('Ann Author')
    expect(book.info.description).toBe('Hello World')
    expect(book.info.coverPath).toBe('OEBPS/img/pic.png')
    expect(book.info.toc.map((item) => item.label)).toEqual(['One', 'Part'])
    expect(book.tocTarget(book.info.toc[1])).toEqual({ section: 1, fragment: 's2' })
  })

  test('builds safe section markup', async () => {
    const book = await EpubBook.open(await zip(epub3))
    const html = await book.sectionHtml(0)
    expect(html).toContain('Content-Security-Policy')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('evil')
    expect(html).toMatch(/<img src="blob:/)
    expect(html).toMatch(/font-size: 1rem/)
    expect(html).toMatch(/font-size: 1\.5rem/)
    expect(html).toContain('calc(50 * var(--reader-vh))')
    expect(html).toContain('<a id="empty"></a>')
  })

  test('text offsets match the rendered markup', async () => {
    const book = await EpubBook.open(await zip(epub3))
    for (const section of [0, 1]) {
      const rendered = new DOMParser().parseFromString(await book.sectionHtml(section), 'text/html')
      const { text, ids } = await book.sectionText(section)
      const index = new TextIndex(rendered.body)
      expect(index.text).toBe(text)
      for (const [id, offset] of ids) expect(index.offsetOfElement(rendered.getElementById(id)!)).toBe(offset)
    }
  })

  test('resolves links and footnotes', async () => {
    const book = await EpubBook.open(await zip(epub3))
    const target = book.resolveLink(0, 'c2.xhtml#n1')
    expect(target).toEqual({ section: 1, fragment: 'n1' })
    expect(await book.noteText(target!)).toBe('A small note.')
    expect(book.resolveLink(0, 'https://example.com')).toBeNull()
  })

  test('searches the whole book', async () => {
    const book = await EpubBook.open(await zip(epub3))
    const found = []
    for await (const batch of book.search('DARK', new AbortController().signal)) found.push(...batch)
    expect(found.map((item) => [item.section, item.match])).toEqual([
      [0, 'dark'],
      [1, 'Dark'],
    ])
  })
})

test('EPUB 2 with loose markup', async () => {
  const book = await EpubBook.open(await zip(epub2))
  expect(book.sectionCount).toBe(1)
  expect(book.info.coverPath).toBe('OEBPS/c.jpg')
  expect(book.info.toc[0].children[0].label).toBe('Inner')
  expect((await book.sectionText(0)).text.replace(/\s+/g, ' ')).toBe('Broken markupSecond')
})

test('rejects copy protected and broken files', async () => {
  const drm = {
    ...epub2,
    'META-INF/encryption.xml': `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#">
<EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>`,
  }
  expect(EpubBook.open(await zip(drm))).rejects.toThrow('copy protected')
  expect(EpubBook.open(new Blob(['nope']))).rejects.toThrow('not a valid EPUB')
})

describe('text index', () => {
  const doc = new DOMParser().parseFromString('<body><p>One <b>two</b></p><p>three</p></body>', 'text/html')
  const index = new TextIndex(doc.body)

  test('maps ranges both ways', () => {
    const range = index.range(4, 7)!
    expect(range.toString()).toBe('two')
    expect(index.offsetOf(range.startContainer, range.startOffset)).toBe(4)
    expect(index.offsetOf(range.endContainer, range.endOffset)).toBe(7)
    expect(index.offsetOf(doc.body, 1)).toBe(7)
    expect(index.offsetOf(doc.body, 2)).toBe(12)
  })

  test('keeps blocks apart when it finds sentences', () => {
    const sentences = splitSentences(index.text, index.blocks(), 'en')
    expect(sentences.map((span) => index.text.slice(span.start, span.end))).toEqual(['One two', 'three'])
  })
})

test('search treats special characters and quotes as text', () => {
  const text = 'Is it (really) “so”? Don’t ask.'
  const blocks = [{ start: 0, end: text.length }]
  expect(searchText(text, blocks, '(really)', 10)).toHaveLength(1)
  expect(searchText(text, blocks, '"so"', 10)).toHaveLength(1)
  expect(searchText(text, blocks, "don't", 10)).toHaveLength(1)
})

test('path and unit helpers', () => {
  expect(resolvePath('OEBPS/a b/c.xhtml', '../x%20y.png#z')).toEqual({ path: 'OEBPS/x y.png', fragment: 'z' })
  expect(normalizeUnits('a{font:12pt/16px x;background:url("data:a3vh")}')).toBe(
    'a{font:1rem/1rem x;background:url("data:a3vh")}',
  )
})
