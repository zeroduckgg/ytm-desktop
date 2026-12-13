import { useState } from 'react'
import {
  ChevronUp,
  Heart,
  ThumbsDown,
  ListMusic,
  MicVocal,
  PictureInPicture2,
  Loader2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react'
import { usePlayer } from '../store/player'
import { useT } from '../store/lang'
import { useLibrary } from '../store/library'
import { useUi } from '../store/ui'
import { useDislike } from '../store/dislike'
import { artistsText, formatTime } from '../utils/format'
import { ErrorBanner } from './ErrorBanner'
import { Thumb } from './Thumb'

const pct = (value: number, max: number): string => `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%`

export function PlayerBar(): JSX.Element {
  const t = useT()
  const track = usePlayer((s) => s.queue[s.index])
  const status = usePlayer((s) => s.status)
  const error = usePlayer((s) => s.error)
  const position = usePlayer((s) => s.position)
  const duration = usePlayer((s) => s.duration)
  const volume = usePlayer((s) => s.volume)
  const muted = usePlayer((s) => s.muted)
  const shuffle = usePlayer((s) => s.shuffle)
  const repeat = usePlayer((s) => s.repeat)
  const { togglePlay, next, prev, seek, setVolume, toggleMute, toggleShuffle, cycleRepeat, retry } = usePlayer.getState()

  const isFav = useLibrary((s) => (track ? s.favIds.has(track.id) : false))
  const toggleFavorite = useLibrary((s) => s.toggleFavorite)
  const disliked = useDislike((s) => (track ? s.ids.has(track.id) : false))
  const queueOpen = useUi((s) => s.queueOpen)
  const toggleQueue = useUi((s) => s.toggleQueue)
  const lyricsOpen = useUi((s) => s.lyricsOpen)
  const toggleLyrics = useUi((s) => s.toggleLyrics)
  const nowPlayingOpen = useUi((s) => s.nowPlayingOpen)

  const [drag, setDrag] = useState<number | null>(null)
  const shown = drag ?? position
  const hasTrack = Boolean(track)
  const effectiveVolume = muted ? 0 : volume

  const commitSeek = (): void => {
    if (drag !== null) {
      seek(drag)
      setDrag(null)
    }
  }

  const ic = (on: boolean): string => `rounded-full p-2 transition-colors ${on ? 'text-white' : 'text-white/70 hover:text-white'}`
  const dot = (on: boolean): JSX.Element | null =>
    on ? <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-accent" /> : null

  return (
    <footer className="relative z-30 border-t border-white/10 bg-black/90">
      <input
        type="range"
        className="range seekline absolute inset-x-0 -top-[3px] z-10 h-[5px] w-full rounded-none"
        min={0}
        max={duration || 0}
        step={0.5}
        value={Math.min(shown, duration || 0)}
        disabled={!hasTrack || !duration}
        aria-label={t('player.seek')}
        style={{ '--p': pct(shown, duration) } as React.CSSProperties}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={commitSeek}
        onKeyUp={commitSeek}
      />
      {status === 'error' && error && (
        <div className="px-4 pt-2">
          <ErrorBanner error={error} onRetry={retry} compact />
        </div>
      )}

      <div className="grid h-[72px] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 pr-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        {/* Info lagu */}
        <div className="flex min-w-0 items-center gap-3">
          <button
            onClick={() => useUi.getState().setNowPlaying(!nowPlayingOpen)}
            disabled={!track}
            title={t('np.open')}
            aria-label={t('np.open')}
            className="shrink-0 outline-none disabled:cursor-default"
          >
            <Thumb src={track?.thumbnail} className="h-[71px] w-[71px] rounded-none" />
          </button>
          <div className="min-w-0 max-w-[240px]">
            <div className="truncate text-sm font-semibold">{track?.title ?? t('player.nothing')}</div>
            <div className="truncate text-sm text-white/60">
              {track ? [artistsText(track), track.album?.name].filter(Boolean).join(' • ') : ''}
            </div>
          </div>
          {track && (
            <button
              onClick={() => void toggleFavorite(track)}
              aria-label={isFav ? t('fav.remove') : t('fav.add')}
              aria-pressed={isFav}
              title={isFav ? t('fav.remove') : t('fav.add')}
              className={`shrink-0 rounded-full p-2 ${isFav ? 'text-accent' : 'text-white/70 hover:text-white'}`}
            >
              <Heart size={20} fill={isFav ? 'currentColor' : 'none'} />
            </button>
          )}
          {track && (
            <button
              onClick={() => {
                if (useDislike.getState().toggle(track.id)) next() // baru ditandai: langsung lanjut ke lagu berikutnya
              }}
              aria-label={disliked ? t('dislike.remove') : t('dislike.add')}
              aria-pressed={disliked}
              title={disliked ? t('dislike.remove') : t('dislike.add')}
              className={`shrink-0 rounded-full p-2 ${disliked ? 'text-accent' : 'text-white/70 hover:text-white'}`}
            >
              <ThumbsDown size={18} fill={disliked ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>

        {/* Kontrol */}
        <div className="flex items-center gap-4">
          <button onClick={toggleShuffle} aria-label={t('player.shuffle')} aria-pressed={shuffle} title={t('player.shuffle')} className={`relative ${ic(shuffle)}`}>
            <Shuffle size={20} />
            {dot(shuffle)}
          </button>
          <button onClick={prev} disabled={!hasTrack} aria-label={t('player.prev')} title={t('player.prev')} className="p-1.5 text-white disabled:opacity-40">
            <SkipBack size={24} />
          </button>
          <button
            onClick={togglePlay}
            disabled={!hasTrack}
            aria-label={status === 'playing' ? t('player.pause') : t('player.play')}
            title={status === 'playing' ? t('player.pause') : t('player.play')}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-black transition-transform hover:scale-105 disabled:opacity-40"
          >
            {status === 'loading' ? (
              <Loader2 size={22} className="animate-spin" />
            ) : status === 'playing' ? (
              <Pause size={22} fill="currentColor" />
            ) : (
              <Play size={22} fill="currentColor" className="translate-x-px" />
            )}
          </button>
          <button onClick={next} disabled={!hasTrack} aria-label={t('player.next')} title={t('player.next')} className="p-1.5 text-white disabled:opacity-40">
            <SkipForward size={24} />
          </button>
          <button onClick={cycleRepeat} aria-label={t('player.repeat')} aria-pressed={repeat !== 'off'} title={t('player.repeat')} className={`relative ${ic(repeat !== 'off')}`}>
            {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
            {dot(repeat !== 'off')}
          </button>
        </div>

        {/* Waktu, volume, panel */}
        <div className="hidden items-center justify-end gap-1 md:flex">
          <span className="mr-2 text-sm tabular-nums text-white/70">
            {formatTime(shown)} / {formatTime(duration)}
          </span>
          <button onClick={toggleMute} aria-label={muted ? t('player.unmute') : t('player.mute')} title={muted ? t('player.unmute') : t('player.mute')} className={ic(false)}>
            {effectiveVolume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <input
            type="range"
            className="range mr-3 w-24"
            min={0}
            max={1}
            step={0.01}
            value={effectiveVolume}
            aria-label={t('player.volume')}
            style={{ '--p': pct(effectiveVolume, 1) } as React.CSSProperties}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
          <button onClick={toggleLyrics} aria-label={t('lyrics.toggle')} aria-pressed={lyricsOpen} title={t('lyrics.toggle')} className={`relative ${ic(lyricsOpen)}`}>
            <MicVocal size={20} />
            {dot(lyricsOpen)}
          </button>
          <button onClick={toggleQueue} aria-label={t('queue.toggle')} aria-pressed={queueOpen} title={t('queue.toggle')} className={`relative ${ic(queueOpen)}`}>
            <ListMusic size={20} />
            {dot(queueOpen)}
          </button>
          <button onClick={() => void window.api.miniToggle()} aria-label={t('mini.open')} title={t('mini.open')} className={ic(false)}>
            <PictureInPicture2 size={20} />
          </button>
          <button
            onClick={() => useUi.getState().setNowPlaying(!nowPlayingOpen)}
            disabled={!track}
            aria-label={t('np.open')}
            title={t('np.open')}
            className={`relative ${ic(nowPlayingOpen)} disabled:opacity-40`}
          >
            <ChevronUp size={22} className={nowPlayingOpen ? 'rotate-180' : ''} />
            {dot(nowPlayingOpen)}
          </button>
        </div>
      </div>
    </footer>
  )
}
