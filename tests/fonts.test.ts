import { expect, test } from 'bun:test'
import { JSDOM } from 'jsdom'
import { applyEpubFonts } from '../src/epub/fonts'
import { withCanelaFallback } from '../src/fonts/canela'

test('Canela is the default for books without a named font', () => {
  const { document } = new JSDOM('<p>Chapter one</p><font face="Missing, Georgia">Text</font>').window
  applyEpubFonts(document, '')
  expect(document.head.textContent).toContain(':where(html){font-family:"Canela Text", Georgia, serif}')
  expect(document.querySelector('font')!.face).toBe('Missing, Canela Text, Georgia')
  expect(withCanelaFallback('serif')).toBe('"Canela Text", serif')
  expect(withCanelaFallback('inherit')).toBe('inherit')
})

test('publisher fonts stay first and Canela precedes other fallbacks', () => {
  const { document } = new JSDOM(`<style>
    @font-face {font-family: Publisher; src: url("blob:font")}
    html {font-family: Publisher, serif}
    @media screen {p {font: italic 1rem "Book, Roman", Georgia, serif !important}}
  </style><p style="font-family: Local, sans-serif">Text</p>`).window
  applyEpubFonts(document, '')
  const css = document.querySelectorAll('style')[1].textContent
  expect(css).toContain('font-family: Publisher;')
  expect(css).toContain('font-family: Publisher, Canela Text, serif')
  expect(css).toContain('italic 1rem "Book, Roman", Canela Text, Georgia, serif !important')
  expect(document.querySelector('p')!.style.fontFamily).toBe('Local, Canela Text, sans-serif')
})
