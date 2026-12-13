import { create } from 'zustand'

/** Tema & warna aksen. Disimpan di localStorage; diterapkan lewat CSS variable di <html>. */
export const THEMES = {
  midnight: { base: '11 11 14', surface: '19 19 24', elevated: '29 29 37', line: '38 38 48' },
  amoled: { base: '0 0 0', surface: '10 10 10', elevated: '24 24 24', line: '38 38 38' },
  ocean: { base: '7 12 22', surface: '13 21 36', elevated: '21 33 54', line: '32 48 76' },
  forest: { base: '8 15 12', surface: '14 25 19', elevated: '22 38 29', line: '33 55 43' },
  plum: { base: '15 9 20', surface: '24 15 31', elevated: '36 24 46', line: '53 36 66' },
  sunset: { base: '20 10 10', surface: '32 17 15', elevated: '48 27 23', line: '70 41 34' },
  mocha: { base: '17 13 11', surface: '28 22 18', elevated: '42 34 28', line: '61 50 41' },
  rose: { base: '20 9 14', surface: '32 15 23', elevated: '48 24 35', line: '69 36 51' },
  graphite: { base: '14 15 17', surface: '23 25 28', elevated: '35 38 42', line: '50 54 59' },
  teal: { base: '6 16 17', surface: '11 27 29', elevated: '18 42 45', line: '28 62 66' },
  indigo: { base: '10 10 24', surface: '17 17 40', elevated: '27 27 62', line: '41 41 90' }
} as const

export const ACCENTS = {
  red: '255 77 77',
  violet: '139 92 246',
  blue: '59 130 246',
  green: '34 197 94',
  amber: '245 158 11',
  pink: '236 72 153'
} as const

export type ThemeName = keyof typeof THEMES
export type AccentName = keyof typeof ACCENTS

const KEY = 'ytm.theme'

function saved(): { theme: ThemeName; accent: AccentName } {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { theme?: string; accent?: string } | null
    return {
      theme: r?.theme && r.theme in THEMES ? (r.theme as ThemeName) : 'midnight',
      accent: r?.accent && r.accent in ACCENTS ? (r.accent as AccentName) : 'red'
    }
  } catch {
    return { theme: 'midnight', accent: 'red' }
  }
}

function apply(theme: ThemeName, accent: AccentName): void {
  const root = document.documentElement.style
  const t = THEMES[theme]
  root.setProperty('--c-base', t.base)
  root.setProperty('--c-surface', t.surface)
  root.setProperty('--c-elevated', t.elevated)
  root.setProperty('--c-line', t.line)
  root.setProperty('--c-accent', ACCENTS[accent])
  window.api?.setOverlayColor?.(t.base)
}

interface ThemeState {
  theme: ThemeName
  accent: AccentName
  setTheme: (t: ThemeName) => void
  setAccent: (a: AccentName) => void
}

export const useTheme = create<ThemeState>((set, get) => {
  const persist = (): void => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ theme: get().theme, accent: get().accent }))
    } catch {
      /* abaikan */
    }
  }
  return {
    ...saved(),
    setTheme: (theme) => {
      set({ theme })
      apply(theme, get().accent)
      persist()
    },
    setAccent: (accent) => {
      set({ accent })
      apply(get().theme, accent)
      persist()
    }
  }
})

/** Panggil sekali sebelum render pertama (jendela utama dan mini player). */
export function initTheme(): void {
  const { theme, accent } = useTheme.getState()
  apply(theme, accent)
}
