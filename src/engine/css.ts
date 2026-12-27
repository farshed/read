import { withCanelaFallback } from '../fonts/canela'
import type { ReaderStyle } from './types'

export interface Geometry {
  mode: 'paged' | 'scroll' | 'fixed'
  width: number
  height: number
  columns: number
  margin: number
  columnWidth: number
}

export function verticalMargin(height: number, percent: number | null) {
  return percent === null ? null : Math.round(height * percent / 100)
}

export const LIGHT_MARKS = { yellow: '#ffe066b8', green: '#a8e6a1b8', blue: '#a6d2ffb8', pink: '#ffb3c7b8', purple: '#d9c2ffb8' }
export const DARK_MARKS = { yellow: '#a88a1599', green: '#3f8a4a99', blue: '#2f6fae99', pink: '#a8456699', purple: '#7450ad99' }

function markCss(dark: boolean, transparentText = false) {
  const colors = Object.entries(dark ? DARK_MARKS : LIGHT_MARKS)
    .map(([name, color]) => `::highlight(mark-${name}){background-color:${color}}`)
    .join('\n')
  return `${colors}
::highlight(mark-underline){text-decoration:underline 2px #ff3b30;text-underline-offset:0.18em}
::highlight(search){${transparentText ? 'background-color:#ff950099' : 'background-color:#ff9500;color:#000'}}
::highlight(speech){background-color:${dark ? '#0a84ff66' : '#0a84ff40'}}
.reader-note{position:absolute;width:12px;height:12px;border-radius:3px;border:1px solid rgb(0 0 0 / 0.2);cursor:pointer;box-sizing:border-box}
.reader-note[data-color=yellow]{background:#ffd60a}
.reader-note[data-color=green]{background:#30d158}
.reader-note[data-color=blue]{background:#409cff}
.reader-note[data-color=pink]{background:#ff6482}
.reader-note[data-color=purple]{background:#bf7af0}
.reader-note[data-color=underline]{background:#ff3b30}`
}

function layoutCss({ mode, width, height, columns, margin, columnWidth }: Geometry, verticalPercent: number | null) {
  const shared = `box-sizing:border-box!important;display:block!important;position:static!important;border:0!important;min-width:0!important;max-width:none!important;min-height:0!important;max-height:none!important;overflow:visible!important;float:none!important`
  if (mode === 'paged') {
    return `
html{height:${height}px!important}
body{${shared};width:${width - 2 * margin}px!important;height:${height}px!important;margin:0 ${margin}px!important;padding:0!important;
column-count:${columns}!important;column-width:${columnWidth}px!important;column-gap:${2 * margin}px!important;column-fill:auto!important}
img,svg,video{max-height:${height}px!important}`
  }
  const vertical = verticalMargin(height, verticalPercent)
  return `
html{height:auto!important}
body{${shared};display:flow-root!important;width:${width - 2 * margin}px!important;height:auto!important;margin:0 ${margin}px!important;padding:${vertical ?? 32}px 0 ${vertical ?? 56}px!important;columns:auto!important}
img,svg,video{max-height:${Math.round(height * 0.9)}px!important}`
}

export function readerCss(style: ReaderStyle, geometry: Geometry): string {
  const { colors } = style
  const selection = geometry.mode === 'fixed' ? '#4a9dff55' : colors.dark ? '#3a6ea5' : '#b4d5fe'
  const page = `
html{overflow:hidden!important;margin:0!important;padding:0!important;border:0!important;background:${colors.background}!important;color-scheme:${colors.dark ? 'dark' : 'light'}}
::selection{background-color:${selection}}`
  if (geometry.mode === 'fixed') {
    return `${page}\nhtml{background:#fff!important;color-scheme:light}\nbody{margin:0}\n${markCss(false, true)}`
  }

  const rules = [
    page,
    `:root{--reader-vw:${geometry.columnWidth / 100}px;--reader-vh:${geometry.height / 100}px}`,
    `html{position:relative!important;width:auto!important;font-size:${16 * style.fontScale}px!important;-webkit-text-size-adjust:100%;text-size-adjust:100%}`,
    `html,body{writing-mode:horizontal-tb!important;-webkit-writing-mode:horizontal-tb!important}`,
    layoutCss(geometry, style.verticalMargin),
    `body{background:none!important;color:${colors.text}!important;overflow-wrap:break-word;-webkit-font-smoothing:antialiased;orphans:2;widows:2}`,
    `div,section,article,main{overflow:visible!important}`,
    `img,svg,video{max-width:100%!important;object-fit:contain;break-inside:avoid}`,
    `table{max-width:100%!important}`,
    `pre{white-space:pre-wrap!important}`,
    `h1,h2,h3,h4,h5,h6{break-after:avoid;break-inside:avoid}`,
    `figure{break-inside:avoid;margin-inline:0}`,
    markCss(colors.dark),
  ]
  if (!colors.keepPublisherColors) {
    rules.push(
      `body *{color:inherit!important;background-color:transparent!important;border-color:currentColor!important;text-shadow:none!important}`,
      `body a:any-link,body a:any-link *{color:${colors.link}!important}`,
    )
  }
  if (style.fontFamily) {
    rules.push(
      `body,body :not(pre,code,kbd,samp,pre *,code *,svg *,math,math *){font-family:${withCanelaFallback(style.fontFamily)}!important}`,
    )
  }
  if (style.weight !== 400) {
    if (style.thicken) rules.push(`body,body *{-webkit-text-stroke-width:${((style.weight - 400) * 0.00013).toFixed(4)}em!important}`)
    else rules.push(`body,p,li,dd,dt,td,blockquote{font-weight:${style.weight}!important}`)
    if (style.weight < 400) rules.push(`b,strong{font-weight:700}`)
  }
  if (style.lineHeight) {
    rules.push(`body,p,li,dd,dt,div,blockquote,td{line-height:${style.lineHeight}!important}`)
  }
  if (style.letterSpacing) rules.push(`body,p,li,dd,dt,div,blockquote{letter-spacing:${style.letterSpacing}em!important}`)
  if (style.wordSpacing) rules.push(`body,p,li,dd,dt,div,blockquote{word-spacing:${style.wordSpacing}em!important}`)
  if (style.justify !== null) {
    rules.push(
      style.justify
        ? `[data-flow]{text-align:justify!important;-webkit-hyphens:auto!important;hyphens:auto!important}`
        : `[data-flow]{text-align:start!important;-webkit-hyphens:manual!important;hyphens:manual!important}`,
    )
  }
  return rules.join('\n')
}
