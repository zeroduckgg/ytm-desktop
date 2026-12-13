import { create } from 'zustand'

/** Lagu yang ditandai "tidak suka": dilewati saat pindah otomatis dan tidak ikut autoplay. Disimpan lokal di perangkat ini. */
const KEY = 'ytm.disliked'
const MAX = 2000

function load(): string[] {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown
    return Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{11}$/.test(x)).slice(-MAX) : []
  } catch {
    return []
  }
}

interface DislikeState {
  ids: Set<string>
  toggle: (id: string) => boolean
}

export const useDislike = create<DislikeState>((set, get) => ({
  ids: new Set(load()),
  /** Mengembalikan true bila lagu sekarang ditandai tidak suka. */
  toggle: (id) => {
    const next = new Set(get().ids)
    const added = !next.delete(id)
    if (added) next.add(id)
    try {
      localStorage.setItem(KEY, JSON.stringify([...next].slice(-MAX)))
    } catch {
      /* abaikan */
    }
    set({ ids: next })
    return added
  }
}))

export const isDisliked = (id: string): boolean => useDislike.getState().ids.has(id)
