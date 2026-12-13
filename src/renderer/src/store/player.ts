import { create } from 'zustand'
import type { AppError, MediaCommand, SessionState, Track } from '@shared/types'
import { bindAudio, getAnalyser } from '../audio/eq'
import { abLoopTarget, fadeFactor, isSilent, skipTarget } from '../utils/playbackMath'
import { usePlayback } from './playback'
import { isDisliked } from './dislike'
import { tr } from './lang'
import { useLibrary } from './library'
import { useToast } from './toast'

export type PlayerStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error'
export type RepeatMode = 'off' | 'all' | 'one'

interface PlayerState {
  queue: Track[]
  index: number
  status: PlayerStatus
  error: AppError | null
  position: number
  duration: number
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: RepeatMode

  playTrack: (track: Track, queue?: Track[]) => void
  /** Putar seluruh daftar dari awal (atau mulai dari lagu acak + shuffle aktif). */
  playAll: (tracks: Track[], shuffle?: boolean) => void
  togglePlay: () => void
  next: () => void
  prev: () => void
  stop: () => void
  seek: (seconds: number) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  retry: () => void
  /** Mengembalikan antrian terakhir dalam keadaan jeda (tidak langsung memutar). */
  restoreSession: (session: SessionState) => void
  /** Mulai radio dari sebuah lagu: antrian diisi lagu-lagu serupa. */
  startRadio: (track: Track) => Promise<void>
  /** Autoplay: saat antrian habis, lanjutkan dengan lagu serupa. */
  autoplay: boolean
  toggleAutoplay: () => void
  /** Kecepatan putar (0.5–2) dan apakah nada dipertahankan. */
  speed: number
  preservePitch: boolean
  setSpeed: (speed: number) => void
  togglePreservePitch: () => void
  handleMediaCommand: (command: MediaCommand) => void

  // Antrian
  addToQueue: (track: Track) => void
  playNext: (track: Track) => void
  playQueueIndex: (index: number) => void
  moveInQueue: (from: number, to: number) => void
  removeFromQueue: (index: number) => void
}

const VOLUME_KEY = 'ytm.volume'
const PREFS_KEY = 'ytm.playerPrefs'

interface Prefs {
  autoplay: boolean
  speed: number
  preservePitch: boolean
}

function loadPrefs(): Prefs {
  try {
    const r = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null
    return {
      autoplay: r?.autoplay !== false, // default aktif
      speed: typeof r?.speed === 'number' && r.speed >= 0.5 && r.speed <= 2 ? r.speed : 1,
      preservePitch: r?.preservePitch !== false
    }
  } catch {
    return { autoplay: true, speed: 1, preservePitch: true }
  }
}

function loadVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY)
    const v = Number(raw)
    if (raw !== null && Number.isFinite(v) && v >= 0 && v <= 1) return v
  } catch {
    /* abaikan */
  }
  return 0.8
}

/* Elemen <audio> tunggal di luar React supaya tidak ikut re-render / unmount. */
let audio: HTMLAudioElement | null = null
let loadToken = 0 // membatalkan hasil resolve lama saat user pindah lagu cepat
let prefetchedKey = '' // lagu berikutnya yang URL-nya sudah dipanaskan (cache di main)
let resumeAt = 0 // posisi (detik) yang dilompati setelah lagu hasil restore sesi dimuat
let retriedFor: string | null = null // retry otomatis sekali per lagu jika URL kedaluwarsa
const history: number[] = [] // riwayat index untuk tombol "previous" saat shuffle
let segments: Array<{ start: number; end: number }> = [] // segmen non-musik (SponsorBlock) lagu aktif
let fadeActive = false // volume sedang dikendalikan fade
let silentSince = 0 // kapan keheningan terdeteksi (ms), 0 = tidak hening
let silentBuf: Uint8Array | null = null

function savePrefs(patch: Partial<Prefs>): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...loadPrefs(), ...patch }))
  } catch {
    /* abaikan */
  }
}

export const usePlayer = create<PlayerState>((set, get) => {
  async function load(index: number, force = false): Promise<void> {
    const track = get().queue[index]
    if (!track) return
    const token = ++loadToken
    set({ index, status: 'loading', error: null, position: 0, duration: track.durationSec ?? 0 })

    const res = await window.api.resolveStream(track.id, force)
    if (token !== loadToken) return
    if (!res.ok) {
      set({ status: 'error', error: res.error })
      return
    }

    const a = getAudio()
    a.src = res.data.url
    usePlayback.getState().clearAB()
    segments = []
    silentSince = 0
    if (usePlayback.getState().fadeSec > 0) {
      a.volume = 0 // fade-in dari senyap; dinaikkan oleh tickExtras
      fadeActive = true
    }
    void window.api.sbSegments(track.id).then((r) => {
      if (token === loadToken && r.ok) segments = r.data
    })
    if (resumeAt > 0) {
      const at = resumeAt
      resumeAt = 0
      a.addEventListener('loadedmetadata', () => (a.currentTime = at), { once: true })
    }
    try {
      await a.play()
    } catch (e) {
      // AbortError = src diganti saat play() berjalan (normal saat skip cepat); error lain ditangani event 'error'
      if ((e as { name?: string })?.name !== 'AbortError') console.warn('[player] play() gagal:', e)
    }
  }

  function getAudio(): HTMLAudioElement {
    if (audio) return audio
    const a = new Audio()
    a.preload = 'auto'
    const prefs = loadPrefs()
    a.defaultPlaybackRate = prefs.speed // src baru mereset playbackRate ke default
    a.playbackRate = prefs.speed
    a.preservesPitch = prefs.preservePitch
    a.crossOrigin = 'anonymous' // proxy lokal mengirim CORS; dibutuhkan agar Web Audio (equalizer) bisa membaca sampel
    a.volume = get().muted ? 0 : get().volume
    audio = a
    bindAudio(a)

    a.addEventListener('playing', () => {
      retriedFor = null
      set({ status: 'playing' })
    })
    a.addEventListener('waiting', () => {
      if (get().status === 'playing') set({ status: 'loading' })
    })
    a.addEventListener('pause', () => {
      if (!a.ended && get().status === 'playing') set({ status: 'paused' })
    })
    a.addEventListener('timeupdate', () => {
      set({ position: a.currentTime })
      prefetchNext(a)
      tickExtras(a)
    })
    // Skip silence perlu pengecekan lebih sering daripada timeupdate (~4 Hz).
    setInterval(() => silenceTick(a), 150)
    a.addEventListener('durationchange', () => {
      if (Number.isFinite(a.duration) && a.duration > 0) set({ duration: a.duration })
    })
    a.addEventListener('ended', () => {
      if (usePlayback.getState().sleepMode === 'track') {
        usePlayback.getState().clearSleep()
        set({ status: 'paused' })
        return
      }
      if (get().repeat === 'one') {
        a.currentTime = 0
        void a.play()
      } else {
        advance(true)
      }
    })
    a.addEventListener('error', () => {
      const track = get().queue[get().index]
      if (!track || get().status === 'idle') return
      if (retriedFor !== track.id) {
        retriedFor = track.id
        void load(get().index, true) // URL mungkin kedaluwarsa -> minta URL baru sekali
      } else {
        set({ status: 'error', error: { code: 'UNKNOWN', message: a.error?.message ?? 'Playback error' } })
      }
    })
    return a
  }

  const firstPlayable = (q: Track[], from: number): number => {
    let j = from
    while (j < q.length && isDisliked(q[j].id)) j++
    return j
  }

  function advance(auto: boolean): void {
    const { queue, index, shuffle, repeat } = get()
    if (queue.length === 0) return

    let target: number
    if (shuffle && queue.length > 1) {
      do {
        target = Math.floor(Math.random() * queue.length)
      } while (target === index)
    } else if (firstPlayable(queue, index + 1) < queue.length) {
      target = firstPlayable(queue, index + 1) // lagu yang ditandai tidak suka dilewati
    } else if (repeat === 'all') {
      target = 0
    } else {
      if (auto && get().autoplay) {
        void autoplayMore()
        return
      }
      if (auto) {
        // akhir antrian: berhenti di lagu terakhir
        getAudio().pause()
        set({ status: 'paused', position: 0 })
      }
      return
    }
    history.push(index)
    void load(target)
  }

  /** Loop A-B, lompat segmen non-musik, dan fade volume; dipanggil dari timeupdate. */
  function tickExtras(a: HTMLAudioElement): void {
    const pb = usePlayback.getState()
    const target = abLoopTarget(a.currentTime, pb.abA, pb.abB)
    if (target !== null) {
      a.currentTime = target
      return
    }
    const skip = skipTarget(a.currentTime, segments, a.duration)
    if (skip !== null) {
      a.currentTime = skip
      return
    }
    if (pb.fadeSec > 0) {
      const base = get().muted ? 0 : get().volume
      // Tanpa fade-out bila A-B aktif (lagu tidak benar-benar berakhir).
      const dur = pb.abA !== null && pb.abB !== null ? Infinity : a.duration
      a.volume = base * fadeFactor(a.currentTime, dur, pb.fadeSec)
      fadeActive = true
    } else if (fadeActive) {
      a.volume = get().muted ? 0 : get().volume
      fadeActive = false
    }
  }

  /** Skip silence: percepat saat hening ≥ 0,6 dtk, kembali normal saat suara muncul. */
  function silenceTick(a: HTMLAudioElement): void {
    const { skipSilence } = usePlayback.getState()
    const speed = get().speed
    if (!skipSilence || get().status !== 'playing' || a.currentTime < 1 || a.duration - a.currentTime < 1) {
      if (silentSince !== 0) {
        silentSince = 0
        a.playbackRate = speed
      }
      return
    }
    const an = getAnalyser()
    if (!an) return
    if (!silentBuf || silentBuf.length !== an.fftSize) silentBuf = new Uint8Array(an.fftSize)
    an.getByteTimeDomainData(silentBuf as never)
    const now = performance.now()
    if (isSilent(silentBuf)) {
      if (silentSince === 0) silentSince = now
      if (now - silentSince > 600) a.playbackRate = Math.min(4, speed * 4)
    } else if (silentSince !== 0) {
      silentSince = 0
      a.playbackRate = speed
    }
  }

  /** Pemanasan: ±25 dtk sebelum lagu habis, minta main process me-resolve URL lagu berikutnya (tanpa jeda saat pindah). */
  function prefetchNext(a: HTMLAudioElement): void {
    const { queue, index, shuffle, repeat } = get()
    if (shuffle || !Number.isFinite(a.duration) || a.duration - a.currentTime > 25) return
    const nextIndex = index + 1 < queue.length ? index + 1 : repeat === 'all' ? 0 : -1
    const next = queue[nextIndex]
    if (!next) return
    const key = `${index}:${next.id}`
    if (key === prefetchedKey) return
    prefetchedKey = key
    void window.api.resolveStream(next.id)
  }

  /** Antrian habis + autoplay aktif: tambahkan lagu serupa dengan lagu terakhir lalu lanjutkan. */
  async function autoplayMore(): Promise<void> {
    const { queue, index } = get()
    const last = queue[queue.length - 1]
    if (!last) return
    const res = await window.api.radio(last.id)
    const have = new Set(get().queue.map((t) => t.id))
    const fresh = res.ok ? res.data.filter((t) => !have.has(t.id) && !isDisliked(t.id)) : []
    if (get().queue.length !== queue.length || get().index !== index) return // user sudah melakukan hal lain
    if (fresh.length === 0) {
      getAudio().pause()
      set({ status: 'paused', position: 0 })
      return
    }
    set({ queue: [...queue, ...fresh] })
    history.push(index)
    void load(queue.length)
  }

  function resetToIdle(): void {
    loadToken++
    const a = getAudio()
    a.pause()
    a.removeAttribute('src')
    a.load()
    history.length = 0
    set({ queue: [], index: -1, status: 'idle', error: null, position: 0, duration: 0 })
  }

  return {
    queue: [],
    index: -1,
    status: 'idle',
    error: null,
    position: 0,
    duration: 0,
    volume: loadVolume(),
    muted: false,
    shuffle: false,
    repeat: 'off',

    playTrack: (track, queue) => {
      const list = queue && queue.length > 0 ? queue : [track]
      const idx = Math.max(0, list.findIndex((t) => t.id === track.id))
      history.length = 0
      retriedFor = null
      resumeAt = 0
      set({ queue: list })
      void load(idx)
    },

    startRadio: async (track) => {
      const res = await window.api.radio(track.id)
      if (!res.ok) {
        useToast.getState().push(tr(`err.${res.error.code}`), 'error')
        return
      }
      if (res.data.length === 0) {
        useToast.getState().push(tr('radio.empty'), 'error')
        return
      }
      get().playTrack(track, [track, ...res.data])
    },

    autoplay: loadPrefs().autoplay,
    toggleAutoplay: () => {
      const autoplay = !get().autoplay
      set({ autoplay })
      savePrefs({ autoplay })
    },

    speed: loadPrefs().speed,
    preservePitch: loadPrefs().preservePitch,
    setSpeed: (speed) => {
      const v = Math.min(2, Math.max(0.5, Math.round(speed * 100) / 100))
      const a = getAudio()
      a.defaultPlaybackRate = v
      a.playbackRate = v
      set({ speed: v })
      savePrefs({ speed: v })
    },
    togglePreservePitch: () => {
      const preservePitch = !get().preservePitch
      getAudio().preservesPitch = preservePitch
      set({ preservePitch })
      savePrefs({ preservePitch })
    },

    restoreSession: (session) => {
      if (get().queue.length > 0 || session.queue.length === 0) return // jangan timpa jika user sudah memutar sesuatu
      const index = Math.min(Math.max(0, session.index), session.queue.length - 1)
      resumeAt = session.position > 3 ? session.position : 0
      set({
        queue: session.queue,
        index,
        status: 'paused',
        error: null,
        position: resumeAt,
        duration: session.queue[index].durationSec ?? 0
      })
    },

    playAll: (tracks, shuffle = false) => {
      if (tracks.length === 0) return
      const start = shuffle ? tracks[Math.floor(Math.random() * tracks.length)] : tracks[0]
      if (shuffle) set({ shuffle: true })
      get().playTrack(start, tracks)
    },

    togglePlay: () => {
      const { status } = get()
      const a = getAudio()
      if (status === 'playing') a.pause()
      else if (status === 'paused') {
        if (a.getAttribute('src')) void a.play()
        else void load(get().index) // sesi hasil restore: belum ada sumber audio
      } else if (status === 'error') get().retry()
    },

    next: () => advance(false),

    prev: () => {
      const { position, index } = get()
      const a = getAudio()
      if (position > 3 || get().queue.length === 0) {
        a.currentTime = 0
        return
      }
      const back = history.pop()
      if (back !== undefined) void load(back)
      else if (index > 0) void load(index - 1)
      else a.currentTime = 0
    },

    stop: () => {
      loadToken++
      const a = getAudio()
      a.pause()
      a.currentTime = 0
      set({ status: 'paused', position: 0 })
    },

    seek: (seconds) => {
      const a = getAudio()
      if (!Number.isFinite(seconds)) return
      a.currentTime = Math.max(0, seconds)
      set({ position: a.currentTime })
    },

    setVolume: (volume) => {
      const v = Math.min(1, Math.max(0, volume))
      getAudio().volume = v
      try {
        localStorage.setItem(VOLUME_KEY, String(v))
      } catch {
        /* abaikan */
      }
      set({ volume: v, muted: false })
    },

    toggleMute: () => {
      const muted = !get().muted
      getAudio().volume = muted ? 0 : get().volume
      set({ muted })
    },

    toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),

    cycleRepeat: () => set((s) => ({ repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' })),

    retry: () => {
      const { index } = get()
      if (index >= 0) {
        retriedFor = null
        void load(index, true)
      }
    },

    handleMediaCommand: (command) => {
      const s = get()
      if (command === 'toggle') s.togglePlay()
      else if (command === 'next') s.next()
      else if (command === 'prev') s.prev()
      else if (command === 'stop') s.stop()
      else if (command === 'mute') s.toggleMute()
      else if (command === 'fav') {
        const track = s.queue[s.index]
        if (track) void useLibrary.getState().toggleFavorite(track)
      }
    },

    /* ----------------------------- Antrian ----------------------------- */

    addToQueue: (track) => {
      if (get().queue.length === 0) {
        get().playTrack(track)
        return
      }
      set((s) => ({ queue: [...s.queue, track] }))
    },

    playNext: (track) => {
      const { queue, index } = get()
      if (queue.length === 0) {
        get().playTrack(track)
        return
      }
      const q = queue.slice()
      q.splice(index + 1, 0, track)
      set({ queue: q })
    },

    playQueueIndex: (i) => {
      const { queue, index } = get()
      if (i < 0 || i >= queue.length) return
      if (index >= 0 && i !== index) history.push(index)
      retriedFor = null
      void load(i)
    },

    moveInQueue: (from, to) => {
      const { queue, index } = get()
      if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return
      const q = queue.slice()
      const [moved] = q.splice(from, 1)
      q.splice(to, 0, moved)

      let idx = index
      if (index === from) idx = to
      else if (from < index && to >= index) idx = index - 1
      else if (from > index && to <= index) idx = index + 1

      history.length = 0 // index lama di riwayat tidak valid lagi setelah urutan berubah
      set({ queue: q, index: idx })
    },

    removeFromQueue: (i) => {
      const { queue, index } = get()
      if (i < 0 || i >= queue.length) return
      const q = queue.filter((_, k) => k !== i)
      history.length = 0

      if (q.length === 0) {
        resetToIdle()
        return
      }
      if (i === index) {
        // Lagu yang sedang diputar dihapus: lanjut ke lagu yang menggantikan posisinya.
        set({ queue: q })
        void load(Math.min(i, q.length - 1))
      } else {
        set({ queue: q, index: i < index ? index - 1 : index })
      }
    }
  }
})
