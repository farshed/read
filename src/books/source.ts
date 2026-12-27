import { splitSentences, searchText, type SectionText, type TextMatch, type TextSpan } from '../epub/text'

export interface TocItem {
  id: string
  label: string
  path: string | null
  fragment: string
  children: TocItem[]
}

export type PageSide = 'left' | 'right' | 'center'

export interface BookInfo {
  title: string
  author: string
  description?: string
  publisher?: string
  published?: string
  language?: string
  subjects: string[]
  fixedLayout: boolean
  rtl: boolean
  spine: { spread?: PageSide }[]
  toc: TocItem[]
}

export interface SearchResult extends TextMatch {
  section: number
}

export interface LinkTarget {
  section: number
  fragment: string
}

export abstract class BookSource {
  abstract readonly info: BookInfo
  private readonly texts = new Map<number, Promise<SectionText>>()

  abstract sectionHtml(section: number): Promise<string>
  prepareFonts?(doc: Document): Promise<void>
  abstract sectionLength(section: number): Promise<number>
  abstract coverBlob(): Promise<Blob | null>
  abstract resolveLink(section: number, href: string): LinkTarget | null
  abstract tocTarget(item: TocItem): LinkTarget | null
  abstract noteText(target: LinkTarget): Promise<string | null>
  protected abstract readText(section: number): Promise<SectionText>

  get sectionCount() {
    return this.info.spine.length
  }

  close() {
    this.texts.clear()
  }

  sectionText(section: number): Promise<SectionText> {
    let text = this.texts.get(section)
    if (!text) {
      text = this.readText(section)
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
}
