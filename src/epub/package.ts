import type { BookInfo, PageSide, TocItem } from '../books/source'
import type { Archive } from './archive'
import { childrenNamed, elements, parseMarkup, parseXml, textOf } from './markup'
import { resolvePath } from './paths'

export interface ManifestItem {
  id: string
  path: string
  type: string
  properties: string[]
}

export interface SpineItem extends ManifestItem {
  spread?: PageSide
}

export interface PackageInfo extends BookInfo {
  identifier: string
  spine: SpineItem[]
  manifest: Map<string, ManifestItem>
  coverPath: string | null
  coverSection: number | null
}

export async function readPackage(archive: Archive): Promise<PackageInfo> {
  const container = await archive.text('META-INF/container.xml')
  const rootPath = container
    ? elements(parseXml(container), 'rootfile')[0]?.getAttribute('full-path')
    : archive.names().find((name) => name.endsWith('.opf'))
  const opfPath = rootPath ? decodeURIComponent(rootPath) : null
  const source = opfPath ? await archive.text(opfPath) : null
  if (!opfPath || !source) throw new Error('This file is not a valid EPUB book.')

  const opf = parseXml(source)
  const metadata = elements(opf, 'metadata')[0] ?? opf.documentElement
  const metas = elements(metadata, 'meta')
  const first = (name: string) => textOf(elements(metadata, name)[0]) || undefined
  const property = (name: string) =>
    textOf(metas.find((meta) => meta.getAttribute('property') === name && !meta.getAttribute('refines')))

  const manifest = new Map<string, ManifestItem>()
  const byId = new Map<string, ManifestItem>()
  for (const element of elements(elements(opf, 'manifest')[0] ?? opf, 'item')) {
    const target = resolvePath(opfPath, element.getAttribute('href') ?? '')
    if (!target) continue
    const item: ManifestItem = {
      id: element.getAttribute('id') ?? '',
      path: target.path,
      type: element.getAttribute('media-type') ?? '',
      properties: (element.getAttribute('properties') ?? '').split(/\s+/).filter(Boolean),
    }
    manifest.set(item.path, item)
    byId.set(item.id, item)
  }

  const spineElement = elements(opf, 'spine')[0]
  const spine: SpineItem[] = []
  for (const ref of spineElement ? elements(spineElement, 'itemref') : []) {
    const item = byId.get(ref.getAttribute('idref') ?? '')
    if (!item || !archive.has(item.path)) continue
    const spread = /page-spread-(left|right|center)/.exec(ref.getAttribute('properties') ?? '')?.[1]
    spine.push({ ...item, spread: spread as SpineItem['spread'] })
  }
  if (!spine.length) throw new Error('This book has no readable content.')

  const uniqueId = opf.documentElement.getAttribute('unique-identifier')
  const identifiers = elements(metadata, 'identifier')
  const identifier = identifiers.find((element) => element.getAttribute('id') === uniqueId) ?? identifiers[0]

  const legacyFixed = metas.some(
    (meta) => meta.getAttribute('name') === 'fixed-layout' && meta.getAttribute('content') === 'true',
  )
  const coverRef = elements(opf, 'reference').find((ref) => ref.getAttribute('type') === 'cover')?.getAttribute('href')
  const coverDocument = coverRef ? resolvePath(opfPath, coverRef)?.path : undefined
  const coverPath = await findCover(archive, manifest, byId, metas, spine)
  const coverSection = findCoverSection(spine, coverDocument, coverPath)

  return {
    title: first('title') ?? 'Untitled',
    author: readAuthors(metadata, metas) || 'Unknown Author',
    description: plainText(first('description')),
    publisher: first('publisher'),
    published: first('date'),
    language: first('language'),
    identifier: textOf(identifier),
    subjects: elements(metadata, 'subject').map(textOf).filter(Boolean),
    fixedLayout: property('rendition:layout') === 'pre-paginated' || legacyFixed,
    rtl: spineElement?.getAttribute('page-progression-direction') === 'rtl',
    spine,
    manifest,
    toc: await readToc(archive, manifest, byId, spineElement, spine),
    coverPath,
    coverSection,
  }
}

function findCoverSection(spine: SpineItem[], documentPath: string | undefined, imagePath: string | null) {
  const declared = spine.findIndex((item) => item.path === documentPath)
  if (declared >= 0) return declared
  const image = spine.findIndex((item) => item.path === imagePath)
  if (image >= 0) return image
  const coverName = /^(?:front[-_ ]?)?cover(?:[-_ ]?page)?$/i
  const named = spine.findIndex(({ id, path }) => coverName.test(id) || coverName.test(path.split('/').pop()!.replace(/\.[^.]+$/, '')))
  return named >= 0 ? named : null
}

function plainText(html: string | undefined) {
  if (!html) return undefined
  return textOf(new DOMParser().parseFromString(html.replace(/<\/p>|<br\s*\/?>/gi, ' $&'), 'text/html').body)
}

function readAuthors(metadata: Element, metas: Element[]) {
  const creators = elements(metadata, 'creator')
  const isAuthor = (creator: Element) => {
    const role = creator.getAttribute('opf:role') ?? textOf(
      metas.find(
        (meta) => meta.getAttribute('property') === 'role' && meta.getAttribute('refines') === `#${creator.getAttribute('id')}`,
      ),
    )
    return !role || role === 'aut'
  }
  const authors = creators.filter(isAuthor)
  return (authors.length ? authors : creators.slice(0, 1)).map(textOf).filter(Boolean).join(', ')
}

async function readToc(
  archive: Archive,
  manifest: Map<string, ManifestItem>,
  byId: Map<string, ManifestItem>,
  spineElement: Element | undefined,
  spine: SpineItem[],
): Promise<TocItem[]> {
  let nextId = 0
  const makeItem = (label: string, href: string | null, base: string, children: TocItem[]): TocItem => {
    const target = href ? resolvePath(base, href) : null
    return {
      id: `toc-${nextId++}`,
      label: label || 'Untitled',
      path: target?.path ?? children[0]?.path ?? null,
      fragment: target ? target.fragment : (children[0]?.fragment ?? ''),
      children,
    }
  }

  const nav = Array.from(manifest.values()).find((item) => item.properties.includes('nav'))
  const navSource = nav && (await archive.text(nav.path))
  if (nav && navSource) {
    const navs = elements(parseMarkup(navSource), 'nav')
    const tocNav = navs.find((element) => element.getAttribute('epub:type')?.split(/\s+/).includes('toc')) ?? navs[0]
    const readList = (list: Element | undefined): TocItem[] =>
      (list ? childrenNamed(list, 'li') : []).map((li) => {
        const label = childrenNamed(li, 'a')[0] ?? childrenNamed(li, 'span')[0] ?? elements(li, 'a')[0]
        return makeItem(textOf(label), label?.getAttribute('href') ?? null, nav.path, readList(childrenNamed(li, 'ol')[0]))
      })
    const items = tocNav ? readList(elements(tocNav, 'ol')[0]) : []
    if (items.length) return items
  }

  const ncx =
    byId.get(spineElement?.getAttribute('toc') ?? '') ??
    Array.from(manifest.values()).find((item) => item.type === 'application/x-dtbncx+xml')
  const ncxSource = ncx && (await archive.text(ncx.path))
  if (ncx && ncxSource) {
    const readPoints = (parent: Element | undefined): TocItem[] =>
      (parent ? childrenNamed(parent, 'navPoint') : []).map((point) =>
        makeItem(
          textOf(childrenNamed(point, 'navLabel')[0]),
          childrenNamed(point, 'content')[0]?.getAttribute('src') ?? null,
          ncx.path,
          readPoints(point),
        ),
      )
    const items = readPoints(elements(parseXml(ncxSource), 'navMap')[0])
    if (items.length) return items
  }

  return spine.map((item, index) => ({
    id: `toc-${index}`,
    label: `Section ${index + 1}`,
    path: item.path,
    fragment: '',
    children: [],
  }))
}

async function findCover(
  archive: Archive,
  manifest: Map<string, ManifestItem>,
  byId: Map<string, ManifestItem>,
  metas: Element[],
  spine: SpineItem[],
): Promise<string | null> {
  const items = Array.from(manifest.values())
  const isImage = (item: ManifestItem | undefined) => item?.type.startsWith('image/') && archive.has(item.path)
  const declared = items.find((item) => item.properties.includes('cover-image'))
  if (declared && isImage(declared)) return declared.path

  const coverId = metas.find((meta) => meta.getAttribute('name') === 'cover')?.getAttribute('content') ?? ''
  const legacy = byId.get(coverId)
  if (legacy && isImage(legacy)) return legacy.path

  const named = items.find((item) => isImage(item) && /cover/i.test(`${item.id} ${item.path}`))
  if (named) return named.path

  const firstPage = await archive.text(spine[0].path)
  if (!firstPage) return null
  const doc = parseMarkup(firstPage)
  const image = elements(doc, 'img')[0] ?? elements(doc, 'image')[0]
  const href = image?.getAttribute('src') ?? image?.getAttribute('xlink:href') ?? image?.getAttribute('href')
  const target = href ? resolvePath(spine[0].path, href) : null
  return target && archive.has(target.path) ? target.path : null
}
