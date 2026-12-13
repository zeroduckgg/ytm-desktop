import { Download, Play, Shuffle } from 'lucide-react'
import type { Track } from '@shared/types'
import { useT } from '../store/lang'
import { useDownloads } from '../store/downloads'
import { usePlayer } from '../store/player'

export function PlayButtons({ tracks }: { tracks: Track[] }): JSX.Element {
  const t = useT()
  const playAll = usePlayer((s) => s.playAll)
  const disabled = tracks.length === 0

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={() => playAll(tracks)}
        disabled={disabled}
        className="flex items-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-black transition-transform hover:scale-105 disabled:opacity-40 disabled:hover:scale-100"
      >
        <Play size={18} fill="currentColor" /> {t('detail.play')}
      </button>
      <button
        onClick={() => playAll(tracks, true)}
        disabled={disabled}
        className="flex items-center gap-2 rounded-full border border-white/30 px-5 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-40"
      >
        <Shuffle size={18} /> {t('detail.shuffle')}
      </button>
      <button
        onClick={() => void useDownloads.getState().enqueue(tracks)}
        disabled={disabled}
        title={t('dl.downloadAll')}
        className="flex items-center gap-2 rounded-full border border-white/30 px-5 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-40"
      >
        <Download size={18} /> {t('dl.downloadAll')}
      </button>
    </div>
  )
}
