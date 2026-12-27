import { PDFDocument, PDFHexString, type PDFRef } from 'pdf-lib'

export const EM = 160
const hex = (n: number) => n.toString(16).padStart(2, '0')

interface Glyph {
  text: string
  width: number
  ref: PDFRef
}

export interface EncodedText {
  width: number
  runs: { ref: PDFRef; hex: string }[]
}

export class SystemFont {
  private readonly context: CanvasRenderingContext2D
  private readonly glyphs = new Map<string, number>()
  private readonly sets: { ref: PDFRef; glyphs: Glyph[] }[] = []
  private readonly segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

  constructor(private readonly pdf: PDFDocument, private readonly css: string) {
    this.context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  }

  private glyph(text: string) {
    const ctx = this.context
    ctx.font = this.css
    const metrics = ctx.measureText(text)
    const x = Math.ceil(metrics.actualBoundingBoxLeft) + 2
    const y = Math.ceil(metrics.actualBoundingBoxAscent) + 2
    const width = Math.ceil((x + metrics.actualBoundingBoxRight + 2) / 8) * 8
    const height = Math.ceil(y + metrics.actualBoundingBoxDescent + 2)
    ctx.canvas.width = width
    ctx.canvas.height = height
    ctx.font = this.css
    ctx.fillText(text, x, y)
    const pixels = ctx.getImageData(0, 0, width, height).data
    const mask = new Uint8Array(width * height / 8)
    for (let i = 0; i < pixels.length / 4; i++) {
      if (pixels[i * 4 + 3] >= 128) mask[i >> 3] |= 128 >> (i % 8)
    }
    const advance = metrics.width.toFixed(3)
    const header = `${advance} 0 ${-x} ${y - height} ${width - x} ${y} d1
${width} 0 0 ${height} ${-x} ${y - height} cm
BI /W ${width} /H ${height} /IM true /BPC 1 /D [1 0] ID\n`
    const bytes = new Uint8Array(header.length + mask.length + 4)
    bytes.set(new TextEncoder().encode(header))
    bytes.set(mask, header.length)
    bytes.set([10, 69, 73, 10], header.length + mask.length)
    const ref = this.pdf.context.register(this.pdf.context.flateStream(bytes))
    return { text, width: Number(advance), ref }
  }

  encode(text: string): EncodedText {
    const result: EncodedText = { width: 0, runs: [] }
    for (const { segment } of this.segmenter.segment(text)) {
      let index = this.glyphs.get(segment)
      if (index === undefined) {
        index = this.glyphs.size
        if (index % 100 === 0) this.sets.push({ ref: this.pdf.context.nextRef(), glyphs: [] })
        this.sets.at(-1)!.glyphs.push(this.glyph(segment))
        this.glyphs.set(segment, index)
      }
      const set = this.sets[Math.floor(index / 100)]
      const slot = index % 100
      result.width += set.glyphs[slot].width / EM
      const last = result.runs.at(-1)
      if (last?.ref === set.ref) last.hex += hex(slot + 1)
      else result.runs.push({ ref: set.ref, hex: hex(slot + 1) })
    }
    return result
  }

  embed() {
    const { context } = this.pdf
    for (const { ref, glyphs } of this.sets) {
      const entries = glyphs.map(({ text }, i) => `<${hex(i + 1)}> <${PDFHexString.fromText(text).asString().slice(4)}>`)
      const map = context.flateStream(`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /System-UCS def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
${entries.length} beginbfchar
${entries.join('\n')}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end end`)
      const names = glyphs.map((_, i) => `g${i + 1}`)
      context.assign(ref, context.obj({
        Type: 'Font', Subtype: 'Type3',
        FontBBox: [-EM, -EM, EM * 2, EM * 2],
        FontMatrix: [1 / EM, 0, 0, 1 / EM, 0, 0],
        CharProcs: Object.fromEntries(glyphs.map((glyph, i) => [names[i], glyph.ref])),
        Encoding: { Type: 'Encoding', Differences: [1, ...names] },
        FirstChar: 1, LastChar: glyphs.length,
        Widths: glyphs.map((glyph) => glyph.width),
        ToUnicode: context.register(map),
      }))
    }
  }
}
