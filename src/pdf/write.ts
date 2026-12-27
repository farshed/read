import fontkit from '@pdf-lib/fontkit'
import { decodePDFRawStream, PDFDocument, PDFHexString, PDFName, PDFRawStream, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type PDFRef } from 'pdf-lib'
import type { PdfTarget } from './links'
import { SystemFont, type EncodedText } from './systemFont'

interface Box {
  left: number
  top: number
  width: number
  height: number
}

type PageLink = Box & { target: PdfTarget; label?: string }

export interface PdfTextStyle {
  css: string
  url?: string
  size: number
  color: string
  spacing: number
  stroke: number
  slant?: boolean
  underline: boolean
}

export interface PdfWord {
  text: string
  left: number
  baseline: number
  width: number
  style: PdfTextStyle
}

export interface PageLayout {
  section?: number
  isCover?: boolean
  footer?: { number: number; margin: number; ink: string }
  anchors?: { id: string; top: number }[]
  links?: PageLink[]
  width: number
  height: number
  background: string
  words: PdfWord[]
  images: (Box & { blob: Blob })[]
  fills: (Box & { color: string })[]
}

export const FOOTER_HEIGHT = 32

const pt = (px: number) => Math.round(px * 750) / 1000
const round = (value: number) => Math.round(value * 10000) / 10000

function channels(value: string) {
  const values = value.startsWith('#')
    ? value.slice(1).match(/../g)?.map((pair) => parseInt(pair, 16))
    : value.match(/[\d.]+/g)?.slice(0, 3).map(Number)
  return (values ?? [0, 0, 0]).map((c) => round(c / 255))
}

function color(value: string) {
  return channels(value).join(' ')
}

class Fonts {
  private readonly embedded = new Map<string, Promise<PDFFont | null>>()
  private readonly system = new Map<string, SystemFont>()
  private readonly characters = new Map<PDFFont, Set<number>>()
  private readonly cache = new Map<string, Map<string, EncodedText>>()

  constructor(private readonly pdf: PDFDocument) {
    pdf.registerFontkit(fontkit)
  }

  private load(url: string) {
    let font = this.embedded.get(url)
    if (!font) {
      font = fetch(url)
        .then((response) => response.arrayBuffer())
        .then((bytes) => this.pdf.embedFont(bytes, { subset: true, features: { liga: false, clig: false } }))
        .catch(() => null)
      this.embedded.set(url, font)
    }
    return font
  }

  async encode({ text, style: { css, url } }: PdfWord) {
    const key = url ?? css
    let cache = this.cache.get(key)
    if (!cache) this.cache.set(key, cache = new Map())
    const cached = cache.get(text)
    if (cached) return cached
    const font = url && await this.load(url)
    let result: EncodedText
    if (font && this.supports(font, text)) {
      result = {
        width: font.widthOfTextAtSize(text, 1),
        runs: [{ ref: font.ref, hex: font.encodeText(text).asString() }],
      }
    } else {
      let system = this.system.get(css)
      if (!system) this.system.set(css, system = new SystemFont(this.pdf, css))
      result = system.encode(text)
    }
    if (cache.size < 20000) cache.set(text, result)
    return result
  }

  private supports(font: PDFFont, text: string) {
    let chars = this.characters.get(font)
    if (!chars) this.characters.set(font, chars = new Set(font.getCharacterSet()))
    return [...text].every((c) => chars.has(c.codePointAt(0)!))
  }

  async finish() {
    for (const font of this.system.values()) font.embed()
    await this.pdf.flush()
    const { context } = this.pdf
    for (const [ref, stream] of context.enumerateIndirectObjects()) {
      if (!(stream instanceof PDFRawStream) || stream.dict.get(PDFName.of('Subtype')) !== PDFName.of('CIDFontType0C')) continue
      const data = decodePDFRawStream(stream).decode()
      // Fontkit can write the table count into CFF's one-to-four-byte offset size field.
      if (data[3] > 4 || data[3] === 0) {
        data[3] = 4
        context.assign(ref, context.flateStream(data, { Subtype: 'CIDFontType0C' }))
      }
    }
  }
}

function append(page: PDFPage, commands: string[]) {
  const { context } = page.doc
  page.node.addContentStream(context.register(context.flateStream(commands.join('\n'))))
}

async function drawWords(page: PDFPage, words: PdfWord[], fonts: Fonts) {
  if (!words.length) return
  const names = new Map<PDFRef, string>()
  const commands = ['q BT']
  let lastStyle: PdfTextStyle | undefined
  let lastFont: PDFRef | undefined
  for (const word of words) {
    const { style, baseline, left, width } = word
    const encoded = await fonts.encode(word)
    if (!encoded.width) continue
    if (style !== lastStyle) {
      const ink = color(style.color)
      commands.push(`${ink} rg ${ink} RG ${pt(style.stroke)} w ${style.stroke ? 2 : 0} Tr ${pt(style.spacing)} Tc`)
      if (lastStyle?.size !== style.size) lastFont = undefined
      lastStyle = style
    }
    const scale = width / (encoded.width * style.size + style.spacing * [...word.text].length)
    const y = round(page.getHeight() - pt(baseline))
    commands.push(`${scale > 0 && Number.isFinite(scale) ? round(scale) : 1} 0 ${style.slant ? 0.2 : 0} 1 ${pt(left)} ${y} Tm`)
    for (const run of encoded.runs) {
      if (lastFont !== run.ref) {
        let name = names.get(run.ref)
        if (!name) {
          name = 'F' + names.size
          names.set(run.ref, name)
          page.node.setFontDictionary(PDFName.of(name), run.ref)
        }
        commands.push(`/${name} ${pt(style.size)} Tf`)
        lastFont = run.ref
      }
      commands.push(`<${run.hex}> Tj`)
    }
    if (style.underline) commands.push(`ET ${pt(left)} ${round(y - pt(style.size * 0.12))} ${pt(width)} ${pt(style.size * 0.05)} re f BT`)
  }
  commands.push('ET Q')
  append(page, commands)
}

function drawFooter(page: PDFPage, font: PDFFont, footer: NonNullable<PageLayout['footer']>) {
  const text = String(footer.number)
  const size = pt(14)
  const width = font.widthOfTextAtSize(text, size)
  const x = (page.getWidth() - width) / 2
  const y = pt(Math.min(footer.margin / 2, FOOTER_HEIGHT) - 5)
  const [r, g, b] = channels(footer.ink)
  page.drawText(text, { x, y, size, font, color: rgb(r, g, b), opacity: 0.7 })
}

export async function createPdf(title: string, author: string) {
  const pdf = await PDFDocument.create()
  const fonts = new Fonts(pdf)
  let footerFont: PDFFont | undefined
  const images = new Map<Blob, PDFImage>()
  const destinations = new Map<number, Map<string, { page: PDFPage; top: number }>>()
  const links: { page: PDFPage; link: PageLink }[] = []
  pdf.setTitle(title)
  pdf.setAuthor(author)
  pdf.setCreator('Read')
  return {
    async addPage(layout: PageLayout) {
      const { width, height, background, fills, words } = layout
      const page = pdf.addPage([pt(width), pt(height)])
      if (layout.section !== undefined) {
        let section = destinations.get(layout.section)
        if (!section) {
          section = new Map([['', { page, top: 0 }]])
          destinations.set(layout.section, section)
        }
        for (const { id, top } of layout.anchors ?? []) {
          if (!section.has(id)) section.set(id, { page, top })
        }
      }
      for (const link of layout.links ?? []) links.push({ page, link })
      const commands = [`q ${color(background)} rg 0 0 ${pt(width)} ${pt(height)} re f`]
      for (const box of fills) {
        commands.push(`${color(box.color)} rg ${pt(box.left)} ${pt(height - box.top - box.height)} ${pt(box.width)} ${pt(box.height)} re f`)
      }
      append(page, [...commands, 'Q'])
      for (const box of layout.images) {
        let image = images.get(box.blob)
        if (!image) {
          const bytes = await box.blob.arrayBuffer()
          image = box.blob.type === 'image/jpeg' ? await pdf.embedJpg(bytes) : await pdf.embedPng(bytes)
          images.set(box.blob, image)
        }
        page.drawImage(image, { x: pt(box.left), y: pt(height - box.top - box.height), width: pt(box.width), height: pt(box.height) })
      }
      await drawWords(page, words, fonts)
      if (layout.footer) {
        footerFont ??= pdf.embedStandardFont(StandardFonts.Helvetica)
        drawFooter(page, footerFont, layout.footer)
      }
    },
    async save() {
      for (const { page, link } of links) {
        const { target, left, top, width, height } = link
        const y = page.getHeight() - pt(top)
        const annotation = pdf.context.obj({
          Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
          Rect: [pt(left), y - pt(height), pt(left + width), y],
        })
        if (typeof target === 'string') {
          const uri = PDFHexString.of(Array.from(new TextEncoder().encode(target), (b) => b.toString(16).padStart(2, '0')).join(''))
          annotation.set(PDFName.of('A'), pdf.context.obj({ S: 'URI', URI: uri }))
        } else {
          const section = destinations.get(target.section)
          const dest = section?.get(target.fragment) ?? section?.get('')
          if (!dest) continue
          annotation.set(PDFName.of('Dest'), pdf.context.obj([dest.page.ref, 'XYZ', null, dest.page.getHeight() - pt(dest.top), null]))
        }
        page.node.addAnnot(pdf.context.register(annotation))
      }
      await fonts.finish()
      const bytes = await pdf.save()
      return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' })
    },
  }
}
