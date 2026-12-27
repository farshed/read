import { CANELA_STACK, CANELA_WEIGHTS } from '../fonts/canela'
import type { PageColors } from '../engine/types'

export type ThemeId = 'original' | 'quiet' | 'paper' | 'bold' | 'calm' | 'focus'

export interface ThemeTypography {
  font: string
  weight: number
  lineHeight: number | null
  letterSpacing: number
  wordSpacing: number
  margin: number
  verticalMargin: number | null
  justify: boolean | null
}

export interface Theme {
  id: ThemeId
  name: string
  typography: ThemeTypography
  light: PageColors
  dark: PageColors
}

export const REGULAR = 400
export const BOLD = 700

const SYSTEM_WEIGHTS = [300, 400, 500, 600, 700, 800]
const SYNTHETIC_WEIGHTS = [400, 450, 500, 550, 600, 650, 700]

export interface Font {
  id: string
  name: string
  stack: string | null
  weights?: number[]
}

export const FONTS: Font[] = [
  { id: 'original', name: 'Original', stack: null },
  { id: 'athelas', name: 'Athelas', stack: 'Athelas, "Iowan Old Style", Georgia, serif' },
  { id: 'avenir', name: 'Avenir Next', stack: '"Avenir Next", Avenir, "Segoe UI", sans-serif', weights: SYSTEM_WEIGHTS },
  { id: 'canela', name: 'Canela', stack: CANELA_STACK, weights: Object.keys(CANELA_WEIGHTS).map(Number) },
  { id: 'charter', name: 'Charter', stack: 'Charter, "Bitstream Charter", Cambria, serif' },
  { id: 'georgia', name: 'Georgia', stack: 'Georgia, serif' },
  { id: 'iowan', name: 'Iowan', stack: '"Iowan Old Style", "Palatino Linotype", Georgia, serif' },
  { id: 'newyork', name: 'New York', stack: '"New York", ui-serif, Georgia, serif', weights: SYSTEM_WEIGHTS },
  { id: 'palatino', name: 'Palatino', stack: 'Palatino, "Palatino Linotype", "Book Antiqua", serif' },
  { id: 'sanfrancisco', name: 'San Francisco', stack: '-apple-system, system-ui, "Segoe UI", sans-serif', weights: SYSTEM_WEIGHTS },
  { id: 'seravek', name: 'Seravek', stack: 'Seravek, "Gill Sans", Calibri, sans-serif', weights: SYSTEM_WEIGHTS },
  { id: 'times', name: 'Times New Roman', stack: '"Times New Roman", Times, serif' },
]

export function fontById(id: string): Font {
  return FONTS.find((font) => font.id === id) ?? FONTS[0]
}

export function fontStack(id: string) {
  return fontById(id).stack
}

export function fontWeights(font: Font) {
  return font.weights ?? SYNTHETIC_WEIGHTS
}

export function weightFor(font: Font, weight: number) {
  return fontWeights(font).reduce((best, next) => Math.abs(next - weight) <= Math.abs(best - weight) ? next : best)
}

const base: ThemeTypography = {
  font: 'original',
  weight: REGULAR,
  lineHeight: null,
  letterSpacing: 0,
  wordSpacing: 0,
  margin: 10,
  verticalMargin: null,
  justify: null,
}

const colors = (background: string, text: string, link: string, dark = false): PageColors => ({
  background,
  text,
  link,
  dark,
  keepPublisherColors: false,
})

export const THEMES: Theme[] = [
  {
    id: 'original',
    name: 'Original',
    typography: base,
    light: { ...colors('#ffffff', '#000000', '#0066cc'), keepPublisherColors: true },
    dark: colors('#000000', '#e8e8ea', '#5eb0ff', true),
  },
  {
    id: 'quiet',
    name: 'Quiet',
    typography: base,
    light: colors('#4a4a4d', '#c9c9ce', '#9ecbff', true),
    dark: colors('#111113', '#8d8d93', '#7fa8d1', true),
  },
  {
    id: 'paper',
    name: 'Paper',
    typography: { ...base, font: 'charter', lineHeight: 1.5 },
    light: colors('#eeedec', '#1d1d1f', '#1f5fa8'),
    dark: colors('#1c1c1e', '#e6e4e2', '#82b7f2', true),
  },
  {
    id: 'bold',
    name: 'Bold',
    typography: { ...base, font: 'sanfrancisco', weight: 600, lineHeight: 1.5 },
    light: colors('#ffffff', '#111113', '#0066cc'),
    dark: colors('#000000', '#ffffff', '#5eb0ff', true),
  },
  {
    id: 'calm',
    name: 'Calm',
    typography: { ...base, font: 'iowan', lineHeight: 1.55 },
    light: colors('#f0e4cf', '#100d0a', '#8a4b12'),
    dark: colors('#40392d', '#efe3cd', '#e8b877', true),
  },
  {
    id: 'focus',
    name: 'Focus',
    typography: { ...base, font: 'avenir', lineHeight: 1.6, letterSpacing: 0.01, margin: 14 },
    light: colors('#fffcf4', '#141205', '#7a5b00'),
    dark: colors('#18160f', '#fffaeb', '#e6c65c', true),
  },
]

export function themeById(id: ThemeId): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]
}
