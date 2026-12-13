import { create } from 'zustand'

interface UiState {
  queueOpen: boolean
  lyricsOpen: boolean
  eqOpen: boolean
  nowPlayingOpen: boolean
  libraryTab: 'playlists' | 'favorites' | 'artists' | 'downloaded' | 'history'
  setLibraryTab: (t: UiState['libraryTab']) => void
  setNowPlaying: (open: boolean) => void
  toggleQueue: () => void
  toggleLyrics: () => void
  toggleEq: () => void
}

// Panel kanan: antrian dan lirik saling menggantikan.
export const useUi = create<UiState>((set) => ({
  queueOpen: false,
  lyricsOpen: false,
  eqOpen: false,
  nowPlayingOpen: false,
  libraryTab: 'playlists',
  setLibraryTab: (libraryTab) => set({ libraryTab }),
  setNowPlaying: (nowPlayingOpen) => set({ nowPlayingOpen }),
  toggleQueue: () => set((s) => ({ queueOpen: !s.queueOpen, lyricsOpen: false })),
  toggleLyrics: () => set((s) => ({ lyricsOpen: !s.lyricsOpen, queueOpen: false })),
  toggleEq: () => set((s) => ({ eqOpen: !s.eqOpen }))
}))
