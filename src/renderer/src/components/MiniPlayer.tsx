import { useEffect, useState } from 'react'
import { Heart, Loader2, Maximize2, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import type { PlayerSnapshot } from '@shared/types'
import { useT } from '../store/lang'
import { Thumb } from './Thumb'

/** Jendela mini player (tanpa bingkai): sampul di kiri, judul + kontrol di kanan. Audio tetap di jendela utama. */
export function MiniPlayer(): JSX.Element {
  const t = useT()
  const [snap, setSnap] = useState<PlayerSnapshot>({ track: null, status: 'idle', position: 0, duration: 0 })

  useEffect(() => {
    const off = window.api.onMiniState(setSnap)
    void window.api.miniCommand('sync').then((res) => {
      if (res.ok && res.data) setSnap(res.data)
    })
    return off
  }, [])

  const cmd = (c: 'toggle' | 'next' | 'prev' | 'fav' | 'mute' | 'expand'): void => void window.api.miniCommand(c)
  const pct = snap.duration > 0 ? Math.min(100, (snap.position / snap.duration) * 100) : 0
  const has = Boolean(snap.track)
  const btn = 'no-drag rounded-full p-2 text-white/80 transition-colors hover:text-white disabled:opacity-40'

  return (
    <div className="drag relative flex h-full select-none bg-black text-white">
      <Thumb src={snap.track?.thumbnail} className="h-full w-[124px] shrink-0 rounded-none" />
      <div className="flex min-w-0 flex-1 flex-col justify-between px-3 pb-2 pt-3">
        <div className="min-w-0 pr-7">
          <div className="truncate text-[17px] font-bold leading-tight">{snap.track?.title ?? t('player.nothing')}</div>
          <div className="truncate text-sm text-white/60">{snap.track?.artist ?? ''}</div>
        </div>
        <div className="flex items-center justify-between">
          <button className={btn} onClick={() => cmd('fav')} disabled={!has} aria-pressed={snap.fav} aria-label={t('fav.add')} title={t('fav.add')}>
            <Heart size={20} className={snap.fav ? 'text-accent' : ''} fill={snap.fav ? 'currentColor' : 'none'} />
          </button>
          <button className={btn} onClick={() => cmd('prev')} disabled={!has} aria-label={t('player.prev')} title={t('player.prev')}>
            <SkipBack size={22} />
          </button>
          <button
            className="no-drag flex h-11 w-11 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 disabled:opacity-40"
            onClick={() => cmd('toggle')}
            disabled={!has}
            aria-label={snap.status === 'playing' ? t('player.pause') : t('player.play')}
            title={snap.status === 'playing' ? t('player.pause') : t('player.play')}
          >
            {snap.status === 'loading' ? (
              <Loader2 size={20} className="animate-spin" />
            ) : snap.status === 'playing' ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" className="translate-x-px" />
            )}
          </button>
          <button className={btn} onClick={() => cmd('next')} disabled={!has} aria-label={t('player.next')} title={t('player.next')}>
            <SkipForward size={22} />
          </button>
          <button className={btn} onClick={() => cmd('mute')} aria-label={snap.muted ? t('player.unmute') : t('player.mute')} title={snap.muted ? t('player.unmute') : t('player.mute')}>
            {snap.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
        </div>
      </div>
      <button
        className="no-drag absolute right-1.5 top-1.5 rounded-full p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
        onClick={() => cmd('expand')}
        aria-label={t('mini.expand')}
        title={t('mini.expand')}
      >
        <Maximize2 size={15} />
      </button>
      <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15">
        <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
