import { usePlayback } from '../store/playback'
import { romanize } from '../utils/romanize'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { AppError, Lyrics } from '@shared/types'
import { useT } from '../store/lang'
import { usePlayer } from '../store/player'
import { ErrorBanner } from './ErrorBanner'

/** Indeks baris aktif: baris terakhir dengan waktu <= posisi (+ sedikit offset agar terasa pas). */
function activeIndex(lines: Array<{ t: number }>, pos: number): number {
  const p = pos + 0.25
  let lo = 0
  let hi = lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid].t <= p) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans
}

const OFFSET_KEY = 'ytm.lyricsOffset'

function loadOffsets(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(OFFSET_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

function saveOffset(id: string, value: number): void {
  try {
    const all = loadOffsets()
    if (value === 0) delete all[id]
    else all[id] = value
    // batasi ukuran: simpan 200 lagu terakhir yang diatur
    const keys = Object.keys(all)
    if (keys.length > 200) delete all[keys[0]]
    localStorage.setItem(OFFSET_KEY, JSON.stringify(all))
  } catch {
    /* abaikan */
  }
}

type State = { kind: 'loading' } | { kind: 'error'; error: AppError } | { kind: 'ready'; lyrics: Lyrics }

/** Isi lirik (dimuat untuk lagu yang sedang diputar). Dipakai oleh panel samping dan layar Now Playing. */
export function LyricsView({ large = false }: { large?: boolean }): JSX.Element {
  const t = useT()
  const track = usePlayer((s) => s.queue[s.index])
  const seek = usePlayer((s) => s.seek)
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [offset, setOffset] = useState(0) // detik; positif = lirik muncul lebih awal
  const activeRef = useRef<HTMLButtonElement>(null)

  const trackId = track?.id
  useEffect(() => {
    setOffset(trackId ? (loadOffsets()[trackId] ?? 0) : 0)
  }, [trackId])

  useEffect(() => {
    if (!track) return
    let cancelled = false
    setState({ kind: 'loading' })
    void window.api.lyricsGet(track).then((res) => {
      if (cancelled) return
      setState(res.ok ? { kind: 'ready', lyrics: res.data } : { kind: 'error', error: res.error })
    })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, attempt])

  const synced = state.kind === 'ready' ? state.lyrics.synced : null
  const active = usePlayer((s) => (synced ? activeIndex(synced, s.position + offset) : -1))

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [active, state.kind])

  const size = large ? 'text-3xl' : 'text-xl'
  const romanizeOn = usePlayback((s) => s.romanize)
  const setRomanize = usePlayback((s) => s.setRomanize)
  const roman = useMemo(() => (synced && romanizeOn ? synced.map((l) => romanize(l.text)) : null), [synced, romanizeOn])
  const hasRoman = useMemo(() => (synced ? synced.some((l) => romanize(l.text) !== null) : false), [synced])

  const offsetBar = track && synced && (
    <div className="flex shrink-0 items-center justify-end gap-1 px-5 pb-2 pt-1 text-xs text-muted">
      {hasRoman && (
        <label className="mr-auto flex cursor-pointer items-center gap-1.5">
          <input type="checkbox" role="switch" checked={romanizeOn} onChange={(e) => setRomanize(e.target.checked)} className="h-3.5 w-3.5 accent-accent" />
          {t('lyrics.romanize')}
        </label>
      )}
      <span className="mr-1">{t('lyrics.offset')}</span>
      {[-0.5, 0.5].map((d) => (
        <button
          key={d}
          onClick={() => {
            const v = Math.round((offset + d) * 10) / 10
            setOffset(v)
            if (trackId) saveOffset(trackId, v)
          }}
          className="rounded-full bg-white/10 px-2.5 py-1 tabular-nums hover:bg-white/20"
        >
          {d > 0 ? '+0.5s' : '−0.5s'}
        </button>
      ))}
      <span className="w-12 text-center tabular-nums text-white">{offset > 0 ? `+${offset}` : offset}s</span>
      {offset !== 0 && (
        <button
          onClick={() => {
            setOffset(0)
            if (trackId) saveOffset(trackId, 0)
          }}
          className="rounded-full px-2 py-1 hover:text-white"
        >
          {t('eq.reset')}
        </button>
      )}
    </div>
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      {offsetBar}
      {/* Area gulir: baris di tepi atas/bawah memudar (bukan terpotong keras), dan ada ruang kosong
          setengah tinggi di atas/bawah supaya baris pertama dan terakhir tetap bisa berada di tengah. */}
      <div
        className="min-h-0 flex-1 overflow-y-auto px-5"
        style={{
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 10%, #000 85%, transparent 100%)',
          maskImage: 'linear-gradient(to bottom, transparent 0, #000 10%, #000 85%, transparent 100%)'
        }}
      >
        {!track && <p className="py-6 text-sm text-muted">{t('player.nothing')}</p>}
        {track && state.kind === 'loading' && <p className="py-6 text-sm text-muted">{t('lyrics.loading')}</p>}
        {track && state.kind === 'error' && (
          <div className="py-6">
            <ErrorBanner error={state.error} onRetry={() => setAttempt((n) => n + 1)} compact />
          </div>
        )}
        {track && state.kind === 'ready' && (
          <>
            {state.lyrics.instrumental && <p className="py-6 text-sm text-muted">{t('lyrics.instrumental')}</p>}
            {!state.lyrics.instrumental && !state.lyrics.synced && !state.lyrics.plain && (
              <p className="py-6 text-sm text-muted">{t('lyrics.none')}</p>
            )}
            {state.lyrics.synced && (
              <div className="space-y-4 py-[35vh]">
                {state.lyrics.synced.map((line, i) => (
                  <button
                    key={i}
                    ref={i === active ? activeRef : undefined}
                    onClick={() => seek(line.t)}
                    className={`block w-full origin-left text-left font-bold leading-snug transition-all duration-300 ${size} ${
                      i === active ? 'scale-100 text-white' : 'scale-[0.97] text-white/30 hover:text-white/60'
                    }`}
                  >
                    {line.text || '♪'}
                    {roman?.[i] && <span className="mt-0.5 block text-[0.6em] font-medium opacity-70">{roman[i]}</span>}
                  </button>
                ))}
              </div>
            )}
            {!state.lyrics.synced && state.lyrics.plain && (
              <div className="py-6">
                <p className="mb-3 text-xs text-muted">{t('lyrics.unsynced')}</p>
                <p className="whitespace-pre-wrap text-base leading-relaxed">{state.lyrics.plain}</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
