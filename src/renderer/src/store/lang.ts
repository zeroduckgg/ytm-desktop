import { useCallback } from 'react'
import { create } from 'zustand'
import { dictionary, type Key, type Lang } from '../i18n/dictionary'

const STORAGE_KEY = 'ytm.lang'

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'id' || saved === 'en') return saved
  } catch {
    /* localStorage bisa tidak tersedia */
  }
  return navigator.language.toLowerCase().startsWith('id') ? 'id' : 'en'
}

interface LangState {
  lang: Lang
  setLang: (lang: Lang) => void
}

export const useLang = create<LangState>((set) => ({
  lang: initialLang(),
  setLang: (lang) => {
    try {
      localStorage.setItem(STORAGE_KEY, lang)
    } catch {
      /* abaikan */
    }
    document.documentElement.lang = lang
    set({ lang })
  }
}))

export type Params = Record<string, string | number>
export type TFn = (key: Key, params?: Params) => string

function translate(lang: Lang, key: Key, params?: Params): string {
  let text: string = dictionary[lang][key] ?? dictionary.en[key] ?? key
  if (params) {
    for (const [k, v] of Object.entries(params)) text = text.replaceAll(`{${k}}`, String(v))
  }
  return text
}

/** Untuk komponen React (re-render saat bahasa berganti). */
export function useT(): TFn {
  const lang = useLang((s) => s.lang)
  return useCallback<TFn>((key, params) => translate(lang, key, params), [lang])
}

/** Untuk kode non-React (store, event handler) — membaca bahasa saat dipanggil. */
export function tr(key: Key, params?: Params): string {
  return translate(useLang.getState().lang, key, params)
}
