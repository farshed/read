import { Archive } from './archive'
import { rewriteCss, normalizeUnits, type CssLoader } from './css'
import { readObfuscatedFonts, revealFont } from './encryption'
import { elements, parseMarkup, textOf } from './markup'
import { readPackage, type PackageInfo, type TocItem } from './package'
import { resolvePath } from './paths'
import { TextIndex, findElement, searchText, splitSentences, type TextMatch, type TextSpan } from './text'

const CONTENT_POLICY = [
  "default-src 'none'",
  'img-src blob: data:',
  'media-src blob: data:',
  'font-src blob: data:',
  "style-src 'unsafe-inline' blob:",
].join('; ')

const FORBIDDEN = 'script, iframe, frame, embed, applet, base, meta[http-equiv], template'

const EXTENSION_TYPES: Record<string, string> = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  css: 'text/css',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
}

export interface SectionText {
  text: string
  blocks: TextSpan[]
  ids: Map<string, number>
}

export interface SearchResult extends TextMatch {
  section: number
}

export interface LinkTarget {
  section: number
  fragment: string
}

export class EpubBook implements CssLoader {
  private readonly urls = new Map<string, Promise<string | null>>()
  private readonly html = new Map<number, Promise<string>>()
  private readonly texts = new Map<number, Promise<SectionText>>()
  private readonly sectionByPath = new Map<string, number>()
  private closed = false

  private constructor(
    readonly info: PackageInfo,
    private readonly archive: Archive,
    private readonly obfuscatedFonts: Map<string, string>,
  ) {
    info.spine.forEach((item, index) => {
      if (!this.sectionByPath.has(item.path)) this.sectionByPath.set(item.path, index)
    })
  }

  static async open(file: Blob): Promise<EpubBook> {
    const archive = await Archive.open(file).catch(() => {
      throw new Error('This file is not a valid EPUB book.')
    })
    const fonts = await readObfuscatedFonts(archive)
    return new EpubBook(await readPackage(archive), archive, fonts)
  }

  get sectionCount() {
    return this.info.spine.length
  }

  close() {
    this.closed = true
    for (const pending of this.urls.values()) void pending.then((url) => url && URL.revokeObjectURL(url))
    this.urls.clear()
    this.html.clear()
    this.texts.clear()
  }

  async coverBlob(): Promise<Blob | null> {
    const path = this.info.coverPath
    return path ? this.archive.blob(path, this.typeOf(path)) : null
  }

  async sectionLength(section: number): Promise<number> {
    return (await this.cleanDocument(section)).body.textContent?.length ?? 0
  }

  sectionHtml(section: number): Promise<string> {
    let html = this.html.get(section)
    if (!html) {
      html = this.buildSection(section)
      this.html.set(section, html)
    }
    return html
  }

  sectionText(section: number): Promise<SectionText> {
    let text = this.texts.get(section)
    if (!text) {
      text = this.cleanDocument(section).then((doc) => {
        const index = new TextIndex(doc.body)
        const ids = new Map<string, number>()
        for (const element of doc.body.querySelectorAll('[id], a[name]')) {
          const id = element.id || element.getAttribute('name')
          if (id && !ids.has(id)) ids.set(id, index.offsetOfElement(element))
        }
        return { text: index.text, blocks: index.blocks(), ids }
      })
      this.texts.set(section, text)
    }
    return text
  }

  async sentences(section: number): Promise<TextSpan[]> {
    const { text, blocks } = await this.sectionText(section)
    return splitSentences(text, blocks, this.info.language)
  }

  async *search(query: string, signal: AbortSignal, limit = 500): AsyncGenerator<SearchResult[]> {
    let remaining = limit
    for (let section = 0; section < this.sectionCount && remaining > 0; section++) {
      const { text, blocks } = await this.sectionText(section)
      if (signal.aborted) return
      const matches = searchText(text, blocks, query, remaining)
      remaining -= matches.length
      if (matches.length) yield matches.map((match) => ({ ...match, section }))
    }
  }

  resolveLink(section: number, href: string): LinkTarget | null {
    const target = resolvePath(this.info.spine[section].path, href)
    if (!target) return null
    const index = this.sectionByPath.get(target.path)
    return index === undefined ? null : { section: index, fragment: target.fragment }
  }

  tocTarget(item: TocItem): LinkTarget | null {
    const section = item.path === null ? undefined : this.sectionByPath.get(item.path)
    return section === undefined ? null : { section, fragment: item.fragment }
  }

  async noteText(target: LinkTarget): Promise<string | null> {
    if (!target.fragment) return null
    const doc = await this.cleanDocument(target.section)
    const element = findElement(doc, target.fragment)
    if (!element) return null
    const container = /^(aside|li|p|dd|div|td|section)$/.test(element.localName)
      ? element
      : (element.closest('aside, li, p, dd, div, td') ?? element)
    if (container.localName === 'section' || container === doc.body) return null
    for (const backlink of container.querySelectorAll('[role~="doc-backlink"], a[epub\\:type~="backlink"]')) backlink.remove()
    return textOf(container) || null
  }

  async readCss(href: string, basePath: string) {
    const target = resolvePath(basePath, href)
    const css = target && (await this.archive.text(target.path))
    return target && css ? { css, path: target.path } : null
  }

  async resourceUrl(href: string, basePath: string): Promise<string | null> {
    if (/^data:/i.test(href)) return href
    const target = resolvePath(basePath, href)
    if (!target || !this.archive.has(target.path)) return null
    let url = this.urls.get(target.path)
    if (!url) {
      url = this.createUrl(target.path)
      this.urls.set(target.path, url)
    }
    const resolved = await url
    return resolved && target.fragment ? `${resolved}#${encodeURIComponent(target.fragment)}` : resolved
  }

  private typeOf(path: string) {
    const extension = path.split('.').pop()?.toLowerCase() ?? ''
    return this.info.manifest.get(path)?.type || EXTENSION_TYPES[extension] || 'application/octet-stream'
  }

  private async createUrl(path: string): Promise<string | null> {
    const algorithm = this.obfuscatedFonts.get(path)
    let blob: Blob | null
    if (algorithm) {
      const bytes = await this.archive.bytes(path)
      blob = bytes && new Blob([await revealFont(bytes, algorithm, this.info.identifier)], { type: this.typeOf(path) })
    } else {
      blob = await this.archive.blob(path, this.typeOf(path))
    }
    return blob && !this.closed ? URL.createObjectURL(blob) : null
  }

  private async cleanDocument(section: number): Promise<Document> {
    const item = this.info.spine[section]
    const parser = new DOMParser()
    if (item.type.startsWith('image/')) {
      const doc = document.implementation.createHTMLDocument('')
      const image = doc.createElement('img')
      image.setAttribute('src', item.path.split('/').pop()!)
      doc.body.append(image)
      return doc
    }
    const source = parseMarkup((await this.archive.text(item.path)) ?? '')
    const doc = document.implementation.createHTMLDocument('')
    doc.replaceChild(doc.importNode(source.documentElement, true), doc.documentElement)
    for (const element of doc.querySelectorAll(FORBIDDEN)) element.remove()
    for (const element of doc.querySelectorAll('object')) element.replaceWith(...element.childNodes)
    for (const element of doc.querySelectorAll('*')) {
      for (const { name, value } of Array.from(element.attributes)) {
        if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) element.removeAttribute(name)
      }
    }
    return parser.parseFromString(`<!doctype html>${doc.documentElement.outerHTML}`, 'text/html')
  }

  private async buildSection(section: number): Promise<string> {
    const { path } = this.info.spine[section]
    const doc = await this.cleanDocument(section)
    const jobs: Promise<unknown>[] = []

    const relink = (element: Element, attribute: string) => {
      const href = element.getAttribute(attribute)
      if (!href) return
      jobs.push(
        this.resourceUrl(href, path).then((url) => {
          if (url) element.setAttribute(attribute, url)
          else element.removeAttribute(attribute)
        }),
      )
    }

    for (const element of doc.querySelectorAll('img, source, audio, video')) {
      element.removeAttribute('srcset')
      element.removeAttribute('loading')
      element.removeAttribute('autoplay')
      relink(element, 'src')
      relink(element, 'poster')
    }
    for (const element of elements(doc, 'image')) {
      relink(element, 'xlink:href')
      relink(element, 'href')
    }

    for (const link of doc.querySelectorAll('link')) {
      const href = link.getAttribute('href')
      const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/)
      if (!href || !rel.includes('stylesheet') || rel.includes('alternate')) {
        link.remove()
        continue
      }
      jobs.push(
        this.readCss(href, path).then(async (sheet) => {
          if (!sheet) return link.remove()
          const style = doc.createElement('style')
          style.textContent = escapeStyle(await rewriteCss(sheet.css, sheet.path, this))
          const media = link.getAttribute('media')
          if (media) style.media = media
          link.replaceWith(style)
        }),
      )
    }
    for (const style of doc.querySelectorAll('style')) {
      jobs.push(
        rewriteCss(style.textContent ?? '', path, this).then((css) => {
          style.textContent = escapeStyle(css)
        }),
      )
    }
    for (const element of doc.querySelectorAll('[style]')) {
      const css = element.getAttribute('style')!
      if (/url\(/i.test(css)) {
        jobs.push(rewriteCss(css, path, this).then((value) => element.setAttribute('style', value)))
      } else {
        element.setAttribute('style', normalizeUnits(css))
      }
    }
    await Promise.all(jobs)

    const policy = doc.createElement('meta')
    policy.setAttribute('http-equiv', 'Content-Security-Policy')
    policy.setAttribute('content', CONTENT_POLICY)
    doc.head.prepend(policy)
    return `<!doctype html>${doc.documentElement.outerHTML}`
  }
}

function escapeStyle(css: string) {
  return css.replace(/<\/(style)/gi, '<\\/$1')
}
