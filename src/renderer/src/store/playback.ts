import { create } from 'zustand'

/** Pilihan pemutaran tambahan. Yang disimpan (localStorage): fade, skip silence, visualizer, romanisasi. */
const KEY = 'ytm.playback'

interface Saved {
  fadeSec: number
  skipSilence: boolean
  visualizer: boolean
  romanize: boolean
}

function load(): Saved {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null
    const f = Number(r?.fadeSec)
    return {
      fadeSec: Number.isFinite(f) && f >= 0 && f <= 8 ? Math.round(f) : 0,
      skipSilence: r?.skipSilence === true,
      visualizer: r?.visualizer !== false,
      romanize: r?.romanize === true
    }
  } catch {
    return { fadeSec: 0, skipSilence: false, visualizer: true, romanize: false }
  }
}

export type SleepMode = 'off' | 'timer' | 'track'

interface PlaybackState extends Saved {
  sleepMode: SleepMode
  /** epoch ms; hanya bermakna saat sleepMode === 'timer' */
  sleepEndsAt: number
  abA: number | null
  abB: number | null
  setFade: (s: number) => void
  setSkipSilence: (v: boolean) => void
  setVisualizer: (v: boolean) => void
  setRomanize: (v: boolean) => void
  setSleepMinutes: (min: number) => void
  setSleepTrackEnd: () => void
  clearSleep: () => void
  /** Siklus tombol A-B: set A → set B → hapus. */
  cycleAB: (position: number) => void
  clearAB: () => void
}

export const usePlayback = create<PlaybackState>((set, get) => {
  const persist = (): void => {
    const { fadeSec, skipSilence, visualizer, romanize } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ fadeSec, skipSilence, visualizer, romanize }))
    } catch {
      /* abaikan */
    }
  }
  return {
    ...load(),
    sleepMode: 'off',
    sleepEndsAt: 0,
    abA: null,
    abB: null,
    setFade: (fadeSec) => {
      set({ fadeSec: Math.min(8, Math.max(0, Math.round(fadeSec))) })
      persist()
    },
    setSkipSilence: (skipSilence) => {
      set({ skipSilence })
      persist()
    },
    setVisualizer: (visualizer) => {
      set({ visualizer })
      persist()
    },
    setRomanize: (romanize) => {
      set({ romanize })
      persist()
    },
    setSleepMinutes: (min) => set({ sleepMode: 'timer', sleepEndsAt: Date.now() + Math.max(1, min) * 60_000 }),
    setSleepTrackEnd: () => set({ sleepMode: 'track', sleepEndsAt: 0 }),
    clearSleep: () => set({ sleepMode: 'off', sleepEndsAt: 0 }),
    cycleAB: (position) => {
      const { abA, abB } = get()
      if (abA === null) set({ abA: position, abB: null })
      else if (abB === null) {
        if (position > abA + 0.5) set({ abB: position })
        else set({ abA: position }) // B harus setelah A: anggap pengguna menggeser A
      } else set({ abA: null, abB: null })
    },
    clearAB: () => set({ abA: null, abB: null })
  }
})
