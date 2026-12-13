import { useEffect } from 'react'
import { ChevronDown } from 'lucide-react'
import { useT } from '../store/lang'
import { usePlayer } from '../store/player'
import { useUi } from '../store/ui'
import { artistsText } from '../utils/format'
import { LyricsView } from './LyricsView'
import { QueuePanel } from './QueuePanel'
import { Thumb } from './Thumb'
import { Visualizer } from './Visualizer'
import { usePlayback } from '../store/playback'

/**
 * Tampilan "Sedang diputar": menutupi area konten, bilah pemutar tetap di bawah.
 * Kanan: lirik atau antrean (sesuai tombol di bilah pemutar); tanpa keduanya, sampul di tengah.
 */
export function NowPlaying(): JSX.Element | null {
  const t = useT()
  const open = useUi((s) => s.nowPlayingOpen)
  const setOpen = useUi((s) => s.setNowPlaying)
  const lyricsOpen = useUi((s) => s.lyricsOpen)
  const queueOpen = useUi((s) => s.queueOpen)
  const track = usePlayer((s) => s.queue[s.index])
  const showViz = usePlayback((s) => s.visualizer)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, setOpen])

  // Tidak ada lagu (mis. antrean dikosongkan): tutup otomatis.
  useEffect(() => {
    if (open && !track) setOpen(false)
  }, [open, track, setOpen])

  if (!open || !track) return null
  const side = lyricsOpen || queueOpen

  return (
    <div role="dialog" aria-label={t('np.title')} className="absolute inset-0 z-20 flex animate-fadeIn flex-col overflow-hidden bg-base">
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(700px 500px at 20% 40%, rgb(var(--c-accent) / 0.18), transparent 70%)' }}
      />

      <div className="drag relative flex h-14 shrink-0 items-center px-3">
        <button onClick={() => setOpen(false)} aria-label={t('np.close')} title={`${t('np.close')} (Esc)`} className="no-drag rounded-full p-2 hover:bg-white/10">
          <ChevronDown size={24} />
        </button>
      </div>

      <div className={`relative grid min-h-0 flex-1 gap-10 px-10 pb-4 ${side ? 'md:grid-cols-2 md:px-20' : ''}`}>
        <div className={`flex min-h-0 min-w-0 flex-col justify-center ${side ? '' : 'mx-auto w-full max-w-[460px]'}`}>
          <Thumb src={track.thumbnail} size={640} className="aspect-square max-h-[55vh] w-full max-w-[460px] rounded-lg shadow-2xl shadow-black/60" />
          <div className="mt-5 max-w-[460px]">
            <div className="truncate text-3xl font-extrabold tracking-tight" title={track.title}>{track.title}</div>
            <div className="truncate text-lg text-white/60">{artistsText(track)}</div>
            {showViz && <Visualizer className="mt-3" />}
          </div>
        </div>

        {lyricsOpen && (
          <div className="hidden min-h-0 md:block">
            <LyricsView large />
          </div>
        )}
        {queueOpen && !lyricsOpen && (
          <div className="hidden min-h-0 md:flex md:flex-col">
            <QueuePanel embedded />
          </div>
        )}
      </div>
    </div>
  )
}
