import { create } from 'zustand'

/**
 * Equalizer 10 band + normalisasi volume (Web Audio API).
 * Graf audio BARU dibuat saat fitur pertama kali dinyalakan, jadi tanpa EQ tidak ada tambahan RAM/CPU.
 * Normalisasi = perataan dinamika (compressor + penguatan), bukan ReplayGain per-lagu.
 */
export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const
export const EQ_RANGE = 12 // ±dB

export const PRESETS = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [6, 5, 4, 2, 0, 0, 0, 0, 0, 0],
  treble: [0, 0, 0, 0, 0, 1, 3, 4, 5, 6],
  vocal: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
  rock: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  pop: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
  electronic: [5, 4, 1, 0, -2, 2, 1, 2, 4, 5],
  acoustic: [3, 3, 2, 1, 2, 2, 3, 3, 2, 1]
} as const
export type PresetName = keyof typeof PRESETS

export interface EqSettings {
  enabled: boolean
  normalize: boolean
  preset: PresetName | 'custom'
  gains: number[]
}

const KEY = 'ytm.eq'
const DEFAULT: EqSettings = { enabled: false, normalize: false, preset: 'flat', gains: [...PRESETS.flat] }

function load(): EqSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<EqSettings> | null
    if (raw && Array.isArray(raw.gains) && raw.gains.length === EQ_FREQS.length) {
      return {
        enabled: Boolean(raw.enabled),
        normalize: Boolean(raw.normalize),
        preset: raw.preset && (raw.preset === 'custom' || raw.preset in PRESETS) ? raw.preset : 'custom',
        gains: raw.gains.map((g) => Math.max(-EQ_RANGE, Math.min(EQ_RANGE, Number(g) || 0)))
      }
    }
  } catch {
    /* abaikan */
  }
  return DEFAULT
}

interface EqState extends EqSettings {
  setEnabled: (v: boolean) => void
  setNormalize: (v: boolean) => void
  setPreset: (p: PresetName) => void
  setGain: (band: number, db: number) => void
  reset: () => void
}

export const useEq = create<EqState>((set, get) => {
  const commit = (patch: Partial<EqSettings>): void => {
    set(patch)
    const { enabled, normalize, preset, gains } = get()
    try {
      localStorage.setItem(KEY, JSON.stringify({ enabled, normalize, preset, gains }))
    } catch {
      /* abaikan */
    }
  }
  return {
    ...load(),
    setEnabled: (enabled) => commit({ enabled }),
    setNormalize: (normalize) => commit({ normalize }),
    setPreset: (preset) => commit({ preset, gains: [...PRESETS[preset]] }),
    setGain: (band, db) => {
      const gains = [...get().gains]
      gains[band] = Math.max(-EQ_RANGE, Math.min(EQ_RANGE, db))
      commit({ gains, preset: 'custom' })
    },
    reset: () => commit({ preset: 'flat', gains: [...PRESETS.flat] })
  }
})

/* ----------------------------- Engine ----------------------------- */

let el: HTMLAudioElement | null = null
let ctx: AudioContext | null = null
let filters: BiquadFilterNode[] = []
let comp: DynamicsCompressorNode | null = null
let out: GainNode | null = null
let analyser: AnalyserNode | null = null

function ensureGraph(): boolean {
  if (ctx) return true
  if (!el) return false
  try {
    ctx = new AudioContext({ latencyHint: 'playback' })
    const src = ctx.createMediaElementSource(el)
    filters = EQ_FREQS.map((f, i) => {
      const b = ctx!.createBiquadFilter()
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking'
      b.frequency.value = f
      b.Q.value = 1.1
      b.gain.value = 0
      return b
    })
    comp = ctx.createDynamicsCompressor()
    out = ctx.createGain()
    let node: AudioNode = src
    for (const f of filters) {
      node.connect(f)
      node = f
    }
    node.connect(comp)
    comp.connect(out)
    analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.75
    out.connect(analyser)
    analyser.connect(ctx.destination)
    el.addEventListener('play', () => void ctx?.resume())
    const sink = getSavedSink()
    if (sink) void (ctx as unknown as SinkTarget).setSinkId?.(sink)
    return true
  } catch (e) {
    console.warn('[eq] gagal membuat graf audio:', e)
    ctx = null
    return false
  }
}

function apply(): void {
  const s = useEq.getState()
  if (!s.enabled && !s.normalize && !ctx) return // belum pernah dipakai: jangan bangun graf
  if (!ensureGraph() || !ctx || !comp || !out) return
  const t = ctx.currentTime
  filters.forEach((f, i) => f.gain.setTargetAtTime(s.enabled ? s.gains[i] : 0, t, 0.02))

  if (s.normalize) {
    comp.threshold.setTargetAtTime(-26, t, 0.02)
    comp.knee.setTargetAtTime(24, t, 0.02)
    comp.ratio.setTargetAtTime(4, t, 0.02)
    comp.attack.setTargetAtTime(0.01, t, 0.02)
    comp.release.setTargetAtTime(0.25, t, 0.02)
  } else {
    comp.threshold.setTargetAtTime(0, t, 0.02) // netral: tidak menekan apa pun
    comp.knee.setTargetAtTime(0, t, 0.02)
    comp.ratio.setTargetAtTime(1, t, 0.02)
  }
  // Pre-amp otomatis: kurangi gain sebesar boost terbesar agar tidak clipping; normalisasi menambah makeup gain.
  const boost = s.enabled ? Math.max(0, ...s.gains) : 0
  const gain = Math.pow(10, (s.normalize ? 4 : 0) / 20) * Math.pow(10, -boost / 20)
  out.gain.setTargetAtTime(gain, t, 0.05)
  void ctx.resume()
}

/* ------------------------- Perangkat output ------------------------- */

const SINK_KEY = 'ytm.sinkId'
export const getSavedSink = (): string => {
  try {
    return localStorage.getItem(SINK_KEY) ?? ''
  } catch {
    return ''
  }
}

type SinkTarget = { setSinkId?: (id: string) => Promise<void> }

/** Arahkan suara ke perangkat tertentu ('' = default sistem). Jika graf EQ aktif, sink diatur pada AudioContext. */
export async function setOutputDevice(id: string): Promise<void> {
  try {
    localStorage.setItem(SINK_KEY, id)
  } catch {
    /* abaikan */
  }
  const targets: SinkTarget[] = []
  if (ctx) targets.push(ctx as unknown as SinkTarget)
  if (el) targets.push(el as unknown as SinkTarget)
  for (const t of targets) {
    try {
      await t.setSinkId?.(id)
    } catch (e) {
      console.warn('[audio] setSinkId gagal:', e)
    }
  }
}

/** Analyser keluaran (untuk visualizer & skip silence). Membangun graf audio bila belum ada; null bila gagal. */
export function getAnalyser(): AnalyserNode | null {
  return ensureGraph() ? analyser : null
}

/** Dipanggil sekali oleh player setelah elemen <audio> dibuat. */
export function bindAudio(element: HTMLAudioElement): void {
  el = element
  const saved = getSavedSink()
  if (saved) void setOutputDevice(saved)
  apply()
  useEq.subscribe(apply)
}
