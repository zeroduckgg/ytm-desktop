import { Heart, Loader2, Pause, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { useT } from '../store/lang'
import { useLibrary } from '../store/library'
import { usePlayer } from '../store/player'
import { artistsText, formatTime } from '../utils/format'
import { Thumb } from './Thumb'
import { TrackDownloadButton } from './TrackDownloadButton'
import { TrackMenu } from './TrackMenu'

interface Props {
  track: Track
  /** Daftar lengkap tempat lagu ini berada; dipakai sebagai antrian saat diputar. */
  context: Track[]
  /** Jika diisi (halaman playlist lokal), menu menampilkan "Hapus dari playlist ini". */
  onRemove?: () => void
}

export function TrackRow({ track, context, onRemove }: Props): JSX.Element {
  const t = useT()
  const isCurrent = usePlayer((s) => s.queue[s.index]?.id === track.id)
  const status = usePlayer((s) => s.status)
  const playTrack = usePlayer((s) => s.playTrack)
  const togglePlay = usePlayer((s) => s.togglePlay)
  const isFav = useLibrary((s) => s.favIds.has(track.id))
  const toggleFavorite = useLibrary((s) => s.toggleFavorite)

  const active = isCurrent && (status === 'playing' || status === 'loading')

  const onActivate = (): void => {
    if (isCurrent && status !== 'error') togglePlay()
    else playTrack(track, context)
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onDoubleClick={() => playTrack(track, context)}
      onClick={onActivate}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return // jangan bajak Enter/Spasi milik tombol di dalam baris
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onActivate()
        }
      }}
      className={`group flex cursor-pointer [contain-intrinsic-size:auto_64px] [content-visibility:auto] items-center gap-3 rounded-md px-3 py-2 outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/10 ${
        isCurrent ? 'bg-white/10' : ''
      }`}
    >
      <div className="relative h-12 w-12 shrink-0">
        <Thumb src={track.thumbnail} className="h-12 w-12" />
        <div
          className={`absolute inset-0 flex items-center justify-center rounded-md bg-black/50 text-white ${
            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {isCurrent && status === 'loading' ? (
            <Loader2 size={20} className="animate-spin" />
          ) : active ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" />
          )}
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-medium ${isCurrent ? 'text-accent' : ''}`}>{track.title}</div>
        <div className="truncate text-xs text-muted">{artistsText(track)}</div>
      </div>

      <div className="hidden w-1/4 min-w-0 truncate text-xs text-muted lg:block">{track.album?.name}</div>

      <button
        onClick={(e) => {
          e.stopPropagation()
          void toggleFavorite(track)
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        aria-label={isFav ? t('fav.remove') : t('fav.add')}
        aria-pressed={isFav}
        title={isFav ? t('fav.remove') : t('fav.add')}
        className={`rounded-full p-1.5 transition-opacity ${
          isFav ? 'text-accent opacity-100' : 'text-muted opacity-0 hover:text-white focus-visible:opacity-100 group-hover:opacity-100'
        }`}
      >
        <Heart size={18} fill={isFav ? 'currentColor' : 'none'} />
      </button>

      <TrackDownloadButton track={track} />

      <div className="w-12 shrink-0 text-right text-xs tabular-nums text-muted">
        {track.durationSec ? formatTime(track.durationSec) : ''}
      </div>

      <TrackMenu track={track} onRemove={onRemove} />
    </div>
  )
}
