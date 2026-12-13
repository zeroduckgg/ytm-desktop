import { create } from 'zustand'
import type { AppError, SearchItem, SearchType } from '@shared/types'
import { useNav } from './nav'

interface SearchState {
  query: string
  submitted: string
  type: SearchType
  results: SearchItem[]
  loading: boolean
  error: AppError | null
  suggestions: string[]

  setQuery: (query: string) => void
  loadSuggestions: (query: string) => Promise<void>
  clearSuggestions: () => void
  submit: (query?: string) => Promise<void>
  setType: (type: SearchType) => void
}

let searchToken = 0
let suggestToken = 0

export const useSearch = create<SearchState>((set, get) => {
  async function run(query: string, type: SearchType): Promise<void> {
    const token = ++searchToken
    set({ loading: true, error: null, results: [] })
    const res = await window.api.search(query, type)
    if (token !== searchToken) return // permintaan lama, abaikan
    if (res.ok) set({ results: res.data, loading: false })
    else set({ error: res.error, loading: false })
  }

  return {
    query: '',
    submitted: '',
    type: 'song',
    results: [],
    loading: false,
    error: null,
    suggestions: [],

    setQuery: (query) => set({ query }),

    loadSuggestions: async (query) => {
      const q = query.trim()
      const token = ++suggestToken
      if (!q) {
        set({ suggestions: [] })
        return
      }
      const res = await window.api.suggest(q)
      if (token !== suggestToken) return
      set({ suggestions: res.ok ? res.data : [] }) // saran gagal tidak perlu mengganggu user
    },

    clearSuggestions: () => {
      suggestToken++
      set({ suggestions: [] })
    },

    submit: async (query) => {
      const q = (query ?? get().query).trim()
      if (!q) return
      suggestToken++
      set({ query: q, submitted: q, suggestions: [] })
      useNav.getState().navigate({ name: 'search' })
      await run(q, get().type)
    },

    setType: (type) => {
      if (type === get().type) return
      set({ type })
      const { submitted } = get()
      if (submitted) void run(submitted, type)
    }
  }
})
