const KEYWORD_SIZES: Record<string, string> = {
  'xx-small': '0.5625rem',
  'x-small': '0.625rem',
  small: '0.8125rem',
  medium: '1rem',
  large: '1.125rem',
  'x-large': '1.5rem',
  'xx-large': '2rem',
}

const URL_TOKEN = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"']*))\s*\)/g
const IMPORT_RULE = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?\s*\)?([^;]*);/g

function toRem(value: string) {
  return value
    .replace(/([\d.]+)px\b/gi, (_, n: string) => `${Number(n) / 16}rem`)
    .replace(/([\d.]+)pt\b/gi, (_, n: string) => `${Number(n) / 12}rem`)
}

function scaleUnits(css: string) {
  return css
    .replace(/(^|[;{\s])(font-size\s*:\s*)([^;}!]+)/gi, (_, before: string, property: string, value: string) => {
      const keyword = KEYWORD_SIZES[value.trim().toLowerCase()]
      return before + property + (keyword ?? toRem(value))
    })
    .replace(
      /(^|[;{\s])((?:line-height|font)\s*:\s*)([^;}!]+)/gi,
      (_, before: string, property: string, value: string) => before + property + toRem(value),
    )
    .replace(/(-?[\d.]+)(vh|vw)\b/gi, (_, n: string, unit: string) => `calc(${n} * var(--reader-${unit.toLowerCase()}))`)
}

export function normalizeUnits(css: string): string {
  return css
    .split(/(url\((?:"[^"]*"|'[^']*'|[^)]*)\))/i)
    .map((part, index) => (index % 2 ? part : scaleUnits(part)))
    .join('')
}

async function replaceAsync(source: string, pattern: RegExp, replacer: (match: RegExpMatchArray) => Promise<string>) {
  const matches = Array.from(source.matchAll(pattern))
  const replacements = await Promise.all(matches.map(replacer))
  let result = ''
  let last = 0
  matches.forEach((match, index) => {
    result += source.slice(last, match.index) + replacements[index]
    last = match.index! + match[0].length
  })
  return result + source.slice(last)
}

export interface CssLoader {
  readCss(href: string, basePath: string): Promise<{ css: string; path: string } | null>
  resourceUrl(href: string, basePath: string): Promise<string | null>
}

export async function rewriteCss(css: string, basePath: string, loader: CssLoader, depth = 0): Promise<string> {
  const own = await replaceAsync(normalizeUnits(css), IMPORT_RULE, async (match) => {
    const imported = depth < 5 ? await loader.readCss(match[1], basePath) : null
    if (!imported) return ''
    const body = await rewriteCss(imported.css, imported.path, loader, depth + 1)
    const media = match[2].trim()
    return media ? `@media ${media} {${body}}` : body
  })
  return replaceAsync(own, URL_TOKEN, async (match) => {
    const href = (match[1] ?? match[2] ?? match[3] ?? '').trim()
    if (!href || /^(data|blob):/i.test(href) || href.startsWith('#')) return match[0]
    const url = await loader.resourceUrl(href, basePath)
    return `url("${url ?? 'data:,'}")`
  })
}
