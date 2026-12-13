import { create } from 'zustand'
import type { AppError, LocalPlaylist, Track } from '@shared/types'
import { tr } from './lang'
import { useToast } from './toast'

const toastError = (e: AppError): void => useToast.getState().push(tr(`err.${e.code}`), 'error')
const toastInfo = (text: string): void => useToast.getState().push(text)

interface LibraryState {
  favorites: Track[]
  favIds: Set<string>
  playlists: LocalPlaylist[]
  history: Track[]
  loaded: boolean

  load: () => Promise<void>
  refreshFavorites: () => Promise<void>
  refreshPlaylists: () => Promise<void>
  refreshHistory: () => Promise<void>
  clearHistory: () => Promise<void>
  importPlaylist: (link: string) => Promise<LocalPlaylist | null>
  toggleFavorite: (track: Track) => Promise<void>
  createPlaylist: (name: string) => Promise<LocalPlaylist | null>
  addToPlaylist: (playlist: LocalPlaylist, tracks: Track[]) => Promise<void>
  removeFromPlaylist: (playlistId: number, trackId: string) => Promise<boolean>
  renamePlaylist: (id: number, name: string) => Promise<boolean>
  deletePlaylist: (id: number) => Promise<boolean>
}

export const useLibrary = create<LibraryState>((set, get) => ({
  favorites: [],
  favIds: new Set(),
  playlists: [],
  history: [],
  loaded: false,

  load: async () => {
    const [fav, pls] = await Promise.all([window.api.favoritesList(), window.api.playlistsList()])
    if (fav.ok) set({ favorites: fav.data, favIds: new Set(fav.data.map((t) => t.id)) })
    if (pls.ok) set({ playlists: pls.data })
    set({ loaded: true })
    // Database mungkin tidak bisa dimuat (modul native); beri tahu sekali saat startup.
    if (!fav.ok) toastError(fav.error)
  },

  refreshFavorites: async () => {
    const res = await window.api.favoritesList()
    if (res.ok) set({ favorites: res.data, favIds: new Set(res.data.map((t) => t.id)) })
  },

  refreshPlaylists: async () => {
    const res = await window.api.playlistsList()
    if (res.ok) set({ playlists: res.data })
  },

  refreshHistory: async () => {
    const res = await window.api.historyList()
    if (res.ok) set({ history: res.data })
  },

  clearHistory: async () => {
    const res = await window.api.historyClear()
    if (!res.ok) return toastError(res.error)
    set({ history: [] })
  },

  importPlaylist: async (link) => {
    const res = await window.api.playlistImport(link)
    if (!res.ok) {
      // Pesan khusus: penyebab tersering adalah playlist privat / tautan bukan playlist.
      useToast.getState().push(tr(res.error.code === 'INVALID_INPUT' ? 'library.importInvalid' : res.error.code === 'UNAVAILABLE' ? 'library.importFailed' : `err.${res.error.code}`), 'error')
      return null
    }
    await get().refreshPlaylists()
    toastInfo(tr('library.imported', { name: res.data.playlist.name, n: res.data.count }))
    return res.data.playlist
  },

  toggleFavorite: async (track) => {
    const { favIds, favorites } = get()
    const was = favIds.has(track.id)

    // Optimistic update supaya ikon hati langsung berubah.
    const nextIds = new Set(favIds)
    if (was) nextIds.delete(track.id)
    else nextIds.add(track.id)
    set({ favIds: nextIds, favorites: was ? favorites.filter((t) => t.id !== track.id) : [track, ...favorites] })

    const res = await window.api.favoriteToggle(track)
    if (!res.ok) {
      toastError(res.error)
      await get().refreshFavorites() // kembalikan ke kondisi sebenarnya di database
      return
    }
    toastInfo(tr(was ? 'toast.favRemoved' : 'toast.favAdded'))
  },

  createPlaylist: async (name) => {
    const res = await window.api.playlistCreate(name)
    if (!res.ok) {
      toastError(res.error)
      return null
    }
    await get().refreshPlaylists()
    toastInfo(tr('toast.playlistCreated', { name: res.data.name }))
    return res.data
  },

  addToPlaylist: async (playlist, tracks) => {
    const res = await window.api.playlistAdd(playlist.id, tracks)
    if (!res.ok) {
      toastError(res.error)
      return
    }
    toastInfo(res.data > 0 ? tr('toast.addedPlaylist', { name: playlist.name }) : tr('toast.alreadyInPlaylist'))
    await get().refreshPlaylists()
  },

  removeFromPlaylist: async (playlistId, trackId) => {
    const res = await window.api.playlistRemove(playlistId, trackId)
    if (!res.ok) {
      toastError(res.error)
      return false
    }
    await get().refreshPlaylists()
    return true
  },

  renamePlaylist: async (id, name) => {
    const res = await window.api.playlistRename(id, name)
    if (!res.ok) {
      toastError(res.error)
      return false
    }
    await get().refreshPlaylists()
    return true
  },

  deletePlaylist: async (id) => {
    const res = await window.api.playlistDelete(id)
    if (!res.ok) {
      toastError(res.error)
      return false
    }
    await get().refreshPlaylists()
    return true
  }
}))
