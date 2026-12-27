import { expect, spyOn, test } from 'bun:test'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { leafMargins } from '../src/book3d/leaves'
import { SectionFrame } from '../src/engine/frame'
import { EpubBook } from '../src/epub/book'
import { TextIndex } from '../src/epub/text'
import { BACK_COVER, readCover, type CoverImage } from '../src/pdf/cover'
import { coverImageUrl, exportPdf } from '../src/pdf/export'
import { createPdf, FOOTER_HEIGHT, type PageLayout } from '../src/pdf/write'
import { createPreviewSettings, readerStyle, useSettings } from '../src/store/settings'
import { epub3, zip } from './fixture'

test('only standalone cover images bypass the reader margins', () => {
  const cover = (html: string) => coverImageUrl(new DOMParser().parseFromString(html, 'text/html').body)
  expect(cover('<p style="padding: 24px"><img src="blob:cover"></p>')).toBe('blob:cover')
  expect(cover('<svg><title>Cover</title><image xlink:href="blob:art"/></svg>')).toBe('blob:art')
  expect(cover('<h1>Chapter One</h1><img src="blob:figure">')).toBeNull()
  expect(cover('<svg><image href="blob:art"/><path d="M0 0"/></svg>')).toBeNull()
  expect(cover('<img src="blob:a"><img src="blob:b">')).toBeNull()
})

test('preview changes and restores the PDF style independently of the reader', () => {
  const original = useSettings.getState()
  const preview = createPreviewSettings()
  expect(readerStyle(preview.getState(), false)).toEqual(readerStyle(original, false))
  preview.getState().update({ theme: 'calm', appearance: 'dark' })
  preview.getState().stepFont(1)
  preview.getState().customize({ font: 'canela', weight: 500, margin: 16, lineHeight: 1.8, justify: true })
  const style = readerStyle(preview.getState(), true)
  expect(style.fontFamily).toContain('Canela Text')
  expect(style.fontScale).toBeGreaterThan(readerStyle(original, false).fontScale)
  expect(style).toMatchObject({ weight: 500, margin: 16, lineHeight: 1.8, justify: true, colors: { dark: true } })
  expect(useSettings.getState()).toBe(original)
  preview.getState().restoreReaderSettings()
  expect(readerStyle(preview.getState(), false)).toEqual(readerStyle(original, false))
})

test('preview follows the reader until edited, then keeps an independent snapshot until restored', () => {
  const original = useSettings.getState()
  const preview = createPreviewSettings()
  try {
    expect(preview.getState().theme).toBe(original.theme)
    original.update({ theme: 'paper', appearance: 'light' })
    const edited = createPreviewSettings()
    expect(edited.getState().theme).toBe('paper')
    edited.getState().customize({ font: 'canela', margin: 8, verticalMargin: 5, lineHeight: 1.7 })
    edited.getState().stepFont(1)
    edited.getState().setLinks(false)
    original.update({ theme: 'calm', appearance: 'dark', fontStep: 3 })
    const reopened = createPreviewSettings()
    expect(reopened.getState()).toMatchObject({
      theme: 'paper', appearance: 'light', fontStep: original.fontStep + 1, links: false,
      customizations: { paper: { font: 'canela', margin: 8, verticalMargin: 5, lineHeight: 1.7 } },
    })
    reopened.getState().restoreReaderSettings()
    expect(reopened.getState()).toMatchObject({ theme: 'calm', appearance: 'dark', fontStep: 3, links: true })
    original.update({ theme: 'focus' })
    expect(createPreviewSettings().getState().theme).toBe('focus')
  } finally {
    useSettings.setState(original, true)
    preview.persist.clearStorage()
  }
})

test('changing only link formatting also saves independent PDF settings', () => {
  const original = useSettings.getState()
  const preview = createPreviewSettings()
  try {
    preview.getState().setLinks(false)
    original.update({ theme: 'quiet' })
    expect(createPreviewSettings().getState()).toMatchObject({ theme: original.theme, links: false })
  } finally {
    useSettings.setState(original, true)
    preview.persist.clearStorage()
  }
})

test('PDF margins can be changed independently and restored to reader spacing', () => {
  const preview = createPreviewSettings()
  const margins = () => leafMargins(readerStyle(preview.getState(), false))
  expect(margins()).toEqual({ horizontal: 60, top: 56, bottom: 64 })
  preview.getState().customize({ verticalMargin: 10 })
  expect(margins()).toEqual({ horizontal: 60, top: 86, bottom: 86 })
  preview.getState().customize({ margin: 15 })
  expect(margins()).toEqual({ horizontal: 90, top: 86, bottom: 86 })
  preview.getState().customize({ margin: 0, verticalMargin: 0 })
  expect(margins()).toEqual({ horizontal: 0, top: 0, bottom: 0 })
  preview.getState().restoreReaderSettings()
  expect(margins()).toEqual({ horizontal: 60, top: 56, bottom: 64 })
})

test('unsupported cover uploads are rejected', async () => {
  await expect(readCover(new File(['bad'], 'fake.pdf', { type: 'application/pdf' }))).rejects.toThrow('Unsupported cover format')
})

test('a cover listed after the contents is exported first and only once', async () => {
  const jpeg = createCanvas(40, 80).toBuffer('image/jpeg')
  const source = await EpubBook.open(await zip({
    ...epub3,
    'OEBPS/content.opf': epub3['OEBPS/content.opf']
      .replace('</manifest>', '<item id="art" href="art.xhtml" media-type="application/xhtml+xml"/></manifest>')
      .replace('<spine>', '<spine><itemref idref="nav"/><itemref idref="art"/>')
      .replace('</package>', '<guide><reference type="cover" href="art.xhtml#front"/></guide></package>'),
    'OEBPS/art.xhtml': `<html><body><img src="data:image/jpeg;base64,${jpeg.toString('base64')}"/></body></html>`,
  }))
  const load = spyOn(SectionFrame, 'load').mockImplementation(async (_, section) => {
    const body = document.createElement('body')
    if (section === 1) {
      body.innerHTML = new DOMParser().parseFromString(await source.sectionHtml(section), 'text/html').body.innerHTML
      Object.defineProperties(body.querySelector('img')!, { naturalWidth: { value: 40 }, naturalHeight: { value: 80 } })
    }
    return {
      body, document, section, index: new TextIndex(body), setSize() {}, async applyCss() {}, destroy() {},
    } as unknown as SectionFrame
  })
  const context = createCanvas(1, 1).getContext('2d')
  const canvas = spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  try {
    const replacement = { blob: new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }), width: 40, height: 80 }
    for (const cover of [undefined, replacement]) {
      const layouts: PageLayout[] = []
      const saved = await exportPdf({
        source, title: source.info.title, author: source.info.author,
        style: { ...readerStyle(useSettings.getState(), false), cover },
        host: document.createElement('div'), signal: new AbortController().signal,
        onPage: (layout) => layouts.push(layout),
      })
      expect(layouts.map((page) => page.section)).toEqual([1, 0, 2, 3])
      expect(layouts.map((page) => page.footer?.number)).toEqual([undefined, 2, 3, 4])
      expect(layouts[0].isCover).toBe(true)
      if (cover) expect(layouts[0].images[0].blob).toBe(cover.blob)
      const pdf = await PDFDocument.load(await saved.arrayBuffer())
      expect(pdf.getPageCount()).toBe(4)
      expect(pdf.getPage(0).getSize()).toEqual({ width: 322.5, height: 645 })
    }
    expect(source.info.spine.map((item) => item.id)).toEqual(['nav', 'art', 'c1', 'c2'])
  } finally {
    source.close()
    load.mockRestore()
    canvas.mockRestore()
  }
})

test('PDF and preview preserve page order and numbering when replacing or adding a cover', async () => {
  const source = await EpubBook.open(await zip(epub3))
  const layouts: PageLayout[] = []
  const heights: number[] = []
  let original: 'marked' | 'standalone' | undefined
  const load = spyOn(SectionFrame, 'load').mockImplementation(async (_, section) => {
    const body = document.createElement('body')
    if (section === 0 && original === 'marked') body.setAttribute('epub:type', 'cover')
    if (section === 0 && original === 'standalone') body.innerHTML = '<img src="blob:original">'
    Object.defineProperty(body, 'scrollWidth', { value: 1080 })
    return {
      body, document, section, index: new TextIndex(body),
      setSize: (_width: number, height: number) => heights.push(height),
      firstOffset: () => 0,
      applyCss: async () => {},
      destroy: () => {},
    } as unknown as SectionFrame
  })
  const context = createCanvas(1, 1).getContext('2d')
  const canvas = spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  async function footers(blob: Blob) {
    const standardFontDataUrl = new URL('../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).pathname
    const task = getDocument({ data: await blob.arrayBuffer(), standardFontDataUrl })
    try {
      const doc = await task.promise
      const numbers = []
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i)
        const { items } = await page.getTextContent()
        const text = items.find((item) => 'str' in item)
        if (text) {
          expect(text.transform[4] + text.width / 2).toBeCloseTo(page.view[2] / 2, 1)
          expect(text.transform[5]).toBeWithin(0, FOOTER_HEIGHT * 0.75)
        }
        numbers.push(text?.str)
      }
      return numbers
    } finally {
      await task.destroy()
    }
  }
  try {
    const focused: PageLayout[] = []
    const generate = (cover?: CoverImage, backCover?: CoverImage) => exportPdf({
      source, title: source.info.title, author: source.info.author,
      style: { ...readerStyle(useSettings.getState(), false), verticalMargin: 0, cover, backCover },
      focus: backCover ? BACK_COVER : undefined,
      onFocus: (layout) => focused.push(layout),
      host: document.createElement('div'), signal: new AbortController().signal,
      onPage: (layout) => layouts.push(layout),
    })
    const saved = await generate()
    expect(heights).toEqual([860 - FOOTER_HEIGHT, 860 - FOOTER_HEIGHT])
    expect(await footers(saved)).toEqual(['1', '2', '3', '4'])
    const preview = await createPdf('', '')
    await preview.addPage(layouts[2])
    expect(await footers(await preview.save())).toEqual(['3'])
    original = 'marked'
    layouts.length = 0
    expect(await footers(await generate())).toEqual([undefined, '2', '3', '4'])
    expect(layouts[0].footer).toBeUndefined()
    expect(layouts[1].footer?.number).toBe(2)
    expect(layouts.at(-1)?.footer?.number).toBe(4)

    const jpeg = new Uint8Array(createCanvas(40, 80).toBuffer('image/jpeg'))
    const cover = { blob: new Blob([jpeg], { type: 'image/jpeg' }), width: 40, height: 80 }
    layouts.length = 0
    expect(await footers(await generate(cover))).toEqual([undefined, '2', '3', '4'])
    expect(layouts[0].images[0].blob).toBe(cover.blob)

    layouts.length = 0
    original = 'standalone'
    const replaced = await generate(cover)
    expect(await footers(replaced)).toEqual([undefined, '2', '3'])
    expect(layouts[0].images).toEqual([{ blob: cover.blob, left: 0, top: 0, width: 430, height: 860 }])
    const pdf = await PDFDocument.load(await replaced.arrayBuffer())
    const images = pdf.context.enumerateIndirectObjects().map(([, obj]) => obj)
      .filter((obj) => obj instanceof PDFRawStream && obj.dict.get(PDFName.of('Subtype')) === PDFName.of('Image'))
    expect(images).toHaveLength(1)
    expect((images[0] as PDFRawStream).getContents()).toEqual(jpeg)

    layouts.length = 0
    const back = { blob: new Blob([new Uint8Array(createCanvas(80, 40).toBuffer('image/jpeg'))], { type: 'image/jpeg' }), width: 80, height: 40 }
    const withBack = await generate(cover, back)
    expect(await footers(withBack)).toEqual([undefined, '2', '3', undefined])
    expect(layouts[0].images[0].blob).toBe(cover.blob)
    expect(layouts.at(-1)?.images).toEqual([{ blob: back.blob, left: 0, top: 0, width: 600, height: 300 }])
    expect(layouts.at(-1)?.isCover).toBe(true)
    expect(layouts.at(-1)?.footer).toBeUndefined()
    expect(focused[0]).toBe(layouts.at(-1)!)
    const withBackPdf = await PDFDocument.load(await withBack.arrayBuffer())
    expect(withBackPdf.getPage(3).getSize()).toEqual({ width: 450, height: 225 })

    layouts.length = 0
    original = undefined
    expect(await footers(await generate(undefined, back))).toEqual(['1', '2', '3', '4', undefined])
    expect(layouts.at(-1)?.section).toBe(BACK_COVER.section)

    layouts.length = 0
    expect(await footers(await generate(cover))).toEqual([undefined, '2', '3', '4', '5'])
    expect(layouts.map((layout) => layout.section)).toEqual([-1, 0, 0, 1, 1])
    layouts.length = 0
    expect(await footers(await generate())).toEqual(['1', '2', '3', '4'])
    expect(layouts[0].images).toHaveLength(0)
  } finally {
    source.close()
    load.mockRestore()
    canvas.mockRestore()
  }
})

test('the exported PDF preserves page sizes, metadata and searchable Unicode text', async () => {
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const image = await new Bun.Image(pixel).jpeg().blob()
  const pdf = await createPdf('Two pages', 'Ann Author')
  const font = await Bun.file('src/fonts/canela/CanelaText-Regular.woff2').bytes()
  const style = {
    css: 'normal 400 160px "Canela Text"', size: 18, color: 'rgb(16, 13, 10)', spacing: 0, stroke: 0, underline: false,
    url: 'data:font/woff2;base64,' + Buffer.from(font).toString('base64'),
  }
  const canvas = createCanvas(1, 1)
  const mock = spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    canvas.getContext('2d') as unknown as CanvasRenderingContext2D,
  )
  try {
    await pdf.addPage({
      width: 600, height: 860, background: '#f0e4cf', fills: [], images: [],
      words: [
        { text: 'Café', left: 30, baseline: 74, width: 40, style },
        { text: '日本語📖', left: 75, baseline: 74, width: 72, style },
      ],
    })
  } finally {
    mock.mockRestore()
  }
  const picture = { blob: image, left: 10, top: 10, width: 20, height: 20 }
  await pdf.addPage({
    width: 860, height: 600, background: '#ffffff', fills: [], words: [],
    images: [picture, { ...picture, left: 60 }],
  })
  const blob = await pdf.save()
  expect(blob.type).toBe('application/pdf')
  const parsed = await PDFDocument.load(await blob.arrayBuffer())
  const streams = parsed.context.enumerateIndirectObjects().map(([, obj]) => obj).filter((obj) => obj instanceof PDFRawStream)
  const subtype = (name: string) => streams.filter((stream) => stream.dict.get(PDFName.of('Subtype')) === PDFName.of(name))
  expect(subtype('Image')).toHaveLength(1)
  const fonts = subtype('CIDFontType0C')
  expect(fonts).toHaveLength(1)
  expect(decodePDFRawStream(fonts[0]).decode()[3]).toBeWithin(1, 5)
  const loading = getDocument({ data: await blob.arrayBuffer() })
  try {
    const doc = await loading.promise
    expect(doc.numPages).toBe(2)
    expect((await doc.getMetadata()).info).toMatchObject({ Title: 'Two pages', Author: 'Ann Author' })
    const first = await doc.getPage(1)
    expect(first.view).toEqual([0, 0, 450, 645])
    expect((await doc.getPage(2)).view).toEqual([0, 0, 645, 450])
    const operators = await first.getOperatorList()
    expect(operators.fnArray).toContain(OPS.showText)
    expect(operators.fnArray).not.toContain(OPS.paintImageXObject)
    operators.fnArray.forEach((op, index) => {
      if (op === OPS.setTextRenderingMode) expect(operators.argsArray[index][0]).not.toBe(3)
    })
    const pictures = await (await doc.getPage(2)).getOperatorList()
    expect(pictures.fnArray).toContain(OPS.paintImageXObject)
    const content = await first.getTextContent()
    expect(content.items.map((item) => 'str' in item ? item.str : '').join('')).toBe('Café 日本語📖')
  } finally {
    await loading.destroy()
  }
})

test('cancelling conversion before it starts leaves no frames or partial previews', async () => {
  const source = await EpubBook.open(await zip(epub3))
  const host = document.createElement('div')
  const controller = new AbortController()
  controller.abort()
  try {
    await expect(exportPdf({
      source, host, title: source.info.title, author: source.info.author,
      style: readerStyle(useSettings.getState(), false),
      signal: controller.signal,
      onPage: () => { throw new Error('Unexpected preview') },
    })).rejects.toMatchObject({ name: 'AbortError' })
    expect(host.childElementCount).toBe(0)
  } finally {
    source.close()
  }
})
