import { create } from 'zustand'

export type Route =
  | { name: 'home' }
  | { name: 'explore' }
  | { name: 'search' }
  | { name: 'library' }
  | { name: 'downloads' }
  | { name: 'settings' }
  | { name: 'album'; id: string }
  | { name: 'artist'; id: string }
  | { name: 'playlist'; id: string }
  | { name: 'localPlaylist'; id: number }

interface NavState {
  stack: Route[]
  pos: number
  navigate: (route: Route) => void
  back: () => void
  forward: () => void
}

const same = (a: Route, b: Route): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Router sederhana berbasis riwayat (stack) dengan tombol kembali/maju. */
export const useNav = create<NavState>((set, get) => ({
  stack: [{ name: 'home' }],
  pos: 0,

  navigate: (route) => {
    const { stack, pos } = get()
    if (same(stack[pos], route)) return
    set({ stack: [...stack.slice(0, pos + 1), route], pos: pos + 1 })
  },
  back: () => set((s) => ({ pos: Math.max(0, s.pos - 1) })),
  forward: () => set((s) => ({ pos: Math.min(s.stack.length - 1, s.pos + 1) }))
}))

export const useRoute = (): Route => useNav((s) => s.stack[s.pos])
