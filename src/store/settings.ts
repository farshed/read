import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Book3dLook } from '../book3d/looks'
import type { PageTransition, ReaderStyle, ReadingLayout } from '../engine/types'
import type { HighlightColor } from '../types'
import { BOLD, REGULAR, fontById, themeById, weightFor, type ThemeId, type ThemeTypography } from './themes'

export type Appearance = 'light' | 'dark' | 'system'
export type SortKey = 'recent' | 'title' | 'author' | 'manual'

export const FONT_SCALES = [0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5, 1.7, 1.95, 2.25, 2.6]
export const DEFAULT_FONT_STEP = 4

export interface Settings {
  theme: ThemeId
  appearance: Appearance
  customizations: Partial<Record<ThemeId, Partial<ThemeTypography>>>
  fontStep: number
  layout: ReadingLayout
  book3d: Book3dLook
  columns: 'auto' | 'one' | 'two'
  transition: PageTransition
  highlightColor: HighlightColor
  speechRate: number
  speechVoice: string | null
  libraryView: 'grid' | 'list'
  sort: SortKey
  manualOrder: string[]
  dailyGoalMinutes: number
  yearlyGoalBooks: number
}

interface SettingsStore extends Settings {
  update(changes: Partial<Settings>): void
  customize(changes: Partial<ThemeTypography>): void
  resetTheme(): void
  stepFont(direction: 1 | -1): void
}

export function upgradeSettings<T extends { customizations?: Record<string, object | undefined> }>(stored: T): T {
  const customizations = Object.entries(stored.customizations ?? {}).map(([theme, changes]) => {
    const { bold, ...rest } = (changes ?? {}) as Partial<ThemeTypography> & { bold?: boolean }
    return [theme, bold === undefined ? rest : { ...rest, weight: bold ? BOLD : REGULAR }]
  })
  return { ...stored, customizations: Object.fromEntries(customizations) }
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      theme: 'original',
      appearance: 'system',
      customizations: {},
      fontStep: DEFAULT_FONT_STEP,
      layout: 'paged',
      book3d: { desk: 'walnut', light: 'lamp', tilt: 18, sound: true },
      columns: 'auto',
      transition: 'slide',
      highlightColor: 'yellow',
      speechRate: 1,
      speechVoice: null,
      libraryView: 'grid',
      sort: 'recent',
      manualOrder: [],
      dailyGoalMinutes: 5,
      yearlyGoalBooks: 3,
      update: (changes) => set(changes),
      customize: (changes) =>
        set((state) => ({
          customizations: {
            ...state.customizations,
            [state.theme]: { ...state.customizations[state.theme], ...changes },
          },
        })),
      resetTheme: () =>
        set((state) => ({ customizations: { ...state.customizations, [state.theme]: undefined }, fontStep: DEFAULT_FONT_STEP })),
      stepFont: (direction) =>
        set((state) => ({ fontStep: Math.max(0, Math.min(FONT_SCALES.length - 1, state.fontStep + direction)) })),
    }),
    { name: 'books-settings', version: 1, migrate: (stored) => upgradeSettings(stored as SettingsStore) },
  ),
)

export function typographyOf(settings: Pick<Settings, 'theme' | 'customizations'>): ThemeTypography {
  return { ...themeById(settings.theme).typography, ...settings.customizations[settings.theme] }
}

export function readerStyle(settings: Settings, dark: boolean): ReaderStyle {
  const theme = themeById(settings.theme)
  const { font: fontId, ...typography } = typographyOf(settings)
  const font = fontById(fontId)
  const weight = weightFor(font, typography.weight)
  return {
    ...typography,
    weight,
    thicken: !font.manyWeights && weight < BOLD,
    layout: settings.layout,
    book3d: settings.book3d,
    columns: settings.columns,
    transition: settings.transition,
    fontScale: FONT_SCALES[settings.fontStep] ?? 1,
    fontFamily: font.stack,
    colors: dark ? theme.dark : theme.light,
  }
}
