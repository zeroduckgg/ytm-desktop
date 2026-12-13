import { Loader2, Pause, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { usePlayer } from '../store/player'
import { artistsText } from '../utils/format'
import { Thumb } from './Thumb'

interface Props {
  track: Track
  context: Track[]
}

/** Kartu lagu untuk rak (carousel) di Home/Explore/Artis: klik untuk memutar. */
export function TrackCard({ track, context }: Props): JSX.Element {
  const isCurrent = usePlayer((s) => s.queue[s.index]?.id === track.id)
  const status = usePlayer((s) => s.status)
  const playTrack = usePlayer((s) => s.playTrack)
  const togglePlay = usePlayer((s) => s.togglePlay)

  const onClick = (): void => {
    if (isCurrent && status !== 'error') togglePlay()
    else playTrack(track, context)
  }

  return (
    <button
      onClick={onClick}
      title={track.title}
      className="group block w-full min-w-0 animate-fadeIn rounded-2xl p-2.5 text-left outline-none transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.06] focus-visible:bg-white/10"
    >
      <div className="relative">
        <Thumb src={track.thumbnail} rounded="xl" className="aspect-square w-full" />
        <div
          className={`absolute inset-0 flex items-center justify-center rounded-2xl bg-black/50 ${
            isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          {isCurrent && status === 'loading' ? (
            <Loader2 size={28} className="animate-spin" />
          ) : isCurrent && status === 'playing' ? (
            <Pause size={28} fill="currentColor" />
          ) : (
            <Play size={28} fill="currentColor" />
          )}
        </div>
      </div>
      <div className={`mt-2 truncate text-sm font-medium ${isCurrent ? 'text-accent' : ''}`}>{track.title}</div>
      <div className="truncate text-xs text-muted">{artistsText(track)}</div>
    </button>
  )
}
