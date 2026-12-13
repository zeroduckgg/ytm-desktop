import { AlertCircle, Check, Download, Pause } from 'lucide-react'
import type { Track } from '@shared/types'
import { useT } from '../store/lang'
import { useDownloads } from '../store/downloads'

/** Tombol unduh per lagu: unduh → cincin progres → centang (selesai) / ulangi (gagal). */
export function TrackDownloadButton({ track }: { track: Track }): JSX.Element {
  const t = useT()
  const job = useDownloads((s) => {
    const id = s.byTrack.get(track.id)
    return id ? s.jobs.get(id) : undefined
  })
  const { enqueue, retry, resume } = useDownloads.getState()

  const stop = (e: React.SyntheticEvent): void => e.stopPropagation()
  const base = 'rounded-full p-1.5 transition-opacity'
  const idle = 'text-muted opacity-0 hover:text-white focus-visible:opacity-100 group-hover:opacity-100'

  if (!job || (job.status === 'done' && job.fileMissing)) {
    return (
      <button
        onClick={(e) => {
          stop(e)
          void enqueue([track])
        }}
        onDoubleClick={stop}
        aria-label={t('dl.download')}
        title={t('dl.download')}
        className={`${base} ${idle}`}
      >
        <Download size={18} />
      </button>
    )
  }

  if (job.status === 'done') {
    return (
      <span title={t('dl.downloaded')} aria-label={t('dl.downloaded')} className={`${base} text-accent`}>
        <Check size={18} />
      </span>
    )
  }

  if (job.status === 'error') {
    return (
      <button
        onClick={(e) => {
          stop(e)
          void retry(job.id)
        }}
        onDoubleClick={stop}
        aria-label={t('dl.retry')}
        title={t(`err.${job.error?.code ?? 'UNKNOWN'}`)}
        className={`${base} text-red-300`}
      >
        <AlertCircle size={18} />
      </button>
    )
  }

  if (job.status === 'paused') {
    return (
      <button
        onClick={(e) => {
          stop(e)
          void resume(job.id)
        }}
        onDoubleClick={stop}
        aria-label={t('dl.resume')}
        title={`${t('dl.paused')} — ${t('dl.resume')}`}
        className={`${base} text-muted hover:text-white`}
      >
        <Pause size={18} />
      </button>
    )
  }

  // queued / downloading / converting: cincin progres
  const pct = job.status === 'queued' ? 0 : Math.round(job.progress * 100)
  const r = 8
  const c = 2 * Math.PI * r
  return (
    <span
      title={`${t(job.status === 'queued' ? 'dl.queued' : job.status === 'converting' ? 'dl.converting' : 'dl.downloading')} ${
        job.status === 'downloading' ? pct + '%' : ''
      }`}
      className={`${base} text-accent`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" className={job.status === 'queued' || job.status === 'converting' ? 'animate-spin' : ''}>
        <circle cx="10" cy="10" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
        <circle
          cx="10"
          cy="10"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={job.status === 'downloading' ? c * (1 - job.progress) : c * 0.75}
          transform="rotate(-90 10 10)"
        />
      </svg>
    </span>
  )
}
