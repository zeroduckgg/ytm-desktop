import { useMemo, useState } from 'react'
import { AlertCircle, Check, FolderOpen, Pause, Play, RotateCw, Trash2, X } from 'lucide-react'
import type { DownloadFormat, DownloadJob, DownloadQuality } from '@shared/types'
import { EmptyState, PageShell } from '../components/PageShell'
import { Thumb } from '../components/Thumb'
import { useDownloads } from '../store/downloads'
import { useT, type TFn } from '../store/lang'
import { usePlayer } from '../store/player'
import { artistsText, formatBytes, formatEta } from '../utils/format'

const FORMATS: DownloadFormat[] = ['m4a', 'mp3', 'opus']
const QUALITIES: DownloadQuality[] = [128, 192, 256, 320]
const MAX_ATTEMPTS = 3

type Tab = 'active' | 'done'

/** Pratinjau nama file di sisi UI (pembersihan sebenarnya dilakukan di main process). */
function previewName(template: string, ext: string): string {
  const sample: Record<string, string> = { artist: 'Daft Punk', title: 'One More Time', album: 'Discovery', year: '2001' }
  const out = template.replace(/\{(\w+)\}/g, (_m, k: string) => sample[k] ?? '')
  return `${out || '…'}.${ext}`
}

const btn = 'rounded-full p-2 text-muted transition-colors hover:bg-white/10 hover:text-white'

function statusText(job: DownloadJob, t: TFn): string {
  switch (job.status) {
    case 'queued':
      return job.attempt > 0 ? t('dl.retrying', { a: job.attempt + 1, m: MAX_ATTEMPTS }) : t('dl.queued')
    case 'downloading': {
      const parts = [`${Math.round(job.progress * 100)}%`]
      if (job.speed) parts.push(`${formatBytes(job.speed)}/s`)
      const eta = formatEta(job.etaSec)
      if (eta) parts.push(eta)
      return `${t('dl.downloading')} · ${parts.join(' · ')}`
    }
    case 'converting':
      return t('dl.converting')
    case 'paused':
      return t('dl.paused')
    case 'error':
      return t(`err.${job.error?.code ?? 'UNKNOWN'}`)
    default:
      return t('dl.done')
  }
}

function ActiveRow({ job }: { job: DownloadJob }): JSX.Element {
  const t = useT()
  const { pause, resume, retry, cancel } = useDownloads.getState()
  const running = job.status === 'downloading' || job.status === 'converting' || job.status === 'queued'
  const isError = job.status === 'error'
  const indeterminate = job.status === 'converting' || job.status === 'queued'

  return (
    <div className="flex items-center gap-3 rounded-md px-3 py-2 hover:bg-white/5">
      <Thumb src={job.track.thumbnail} className="h-12 w-12 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{job.track.title}</div>
        <div className="truncate text-xs text-muted">{artistsText(job.track)}</div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full ${isError ? 'bg-red-400' : 'bg-accent'} ${
              indeterminate ? 'w-1/3 animate-pulse' : 'transition-[width] duration-200'
            }`}
            style={indeterminate ? undefined : { width: `${Math.round(job.progress * 100)}%` }}
          />
        </div>
        <div className={`mt-1 flex items-center gap-1 truncate text-xs ${isError ? 'text-red-300' : 'text-muted'}`}>
          {isError && <AlertCircle size={12} className="shrink-0" />}
          <span className="truncate" title={isError ? job.error?.message : undefined}>
            {statusText(job, t)}
          </span>
        </div>
      </div>
      {running && job.status !== 'converting' && (
        <button className={btn} onClick={() => void pause(job.id)} title={t('dl.pause')} aria-label={t('dl.pause')}>
          <Pause size={18} />
        </button>
      )}
      {job.status === 'paused' && (
        <button className={btn} onClick={() => void resume(job.id)} title={t('dl.resume')} aria-label={t('dl.resume')}>
          <Play size={18} />
        </button>
      )}
      {isError && (
        <button className={btn} onClick={() => void retry(job.id)} title={t('dl.retry')} aria-label={t('dl.retry')}>
          <RotateCw size={18} />
        </button>
      )}
      <button className={btn} onClick={() => void cancel(job.id)} title={t('dl.cancel')} aria-label={t('dl.cancel')}>
        <X size={18} />
      </button>
    </div>
  )
}

function DoneRow({ job, all }: { job: DownloadJob; all: DownloadJob[] }): JSX.Element {
  const t = useT()
  const playTrack = usePlayer((s) => s.playTrack)
  const { remove, enqueue } = useDownloads.getState()
  const missing = Boolean(job.fileMissing)
  const queue = useMemo(() => all.filter((j) => !j.fileMissing).map((j) => j.track), [all])

  return (
    <div className="group flex items-center gap-3 rounded-md px-3 py-2 hover:bg-white/5">
      <button
        disabled={missing}
        onClick={() => playTrack(job.track, queue)}
        title={t('dl.play')}
        aria-label={`${t('dl.play')}: ${job.track.title}`}
        className="relative h-12 w-12 shrink-0 disabled:opacity-50"
      >
        <Thumb src={job.track.thumbnail} className="h-12 w-12" />
        {!missing && (
          <span className="absolute inset-0 flex items-center justify-center rounded-md bg-black/50 text-white opacity-0 group-hover:opacity-100">
            <Play size={20} fill="currentColor" />
          </span>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">{job.track.title}</div>
        <div className="truncate text-xs text-muted">{artistsText(job.track)}</div>
      </div>
      <div className={`hidden shrink-0 items-center gap-1 text-xs sm:flex ${missing ? 'text-amber-300' : 'text-muted'}`}>
        {missing ? (
          <>
            <AlertCircle size={14} /> {t('dl.fileMissing')}
          </>
        ) : (
          <>
            <Check size={14} className="text-accent" />
            <span className="uppercase">{job.format}</span>
            <span>· {job.quality}k</span>
            {job.sizeBytes ? <span>· {formatBytes(job.sizeBytes)}</span> : null}
          </>
        )}
      </div>
      {missing ? (
        <button className={btn} onClick={() => void enqueue([job.track])} title={t('dl.download')} aria-label={t('dl.download')}>
          <RotateCw size={18} />
        </button>
      ) : (
        <button
          className={btn}
          onClick={() => void window.api.downloadShowFile(job.id)}
          title={t('dl.showInFolder')}
          aria-label={t('dl.showInFolder')}
        >
          <FolderOpen size={18} />
        </button>
      )}
      <button className={btn} onClick={() => void remove(job.id)} title={t('dl.remove')} aria-label={t('dl.remove')}>
        <Trash2 size={18} />
      </button>
    </div>
  )
}

function SettingsCard(): JSX.Element | null {
  const t = useT()
  const settings = useDownloads((s) => s.settings)
  const { updateSettings, chooseDirectory } = useDownloads.getState()
  const [template, setTemplate] = useState<string | null>(null)
  if (!settings) return null

  const shown = template ?? settings.template
  const label = 'mb-1 block text-xs font-medium text-muted'
  const field = 'rounded-md border border-line bg-elevated px-3 py-1.5 text-sm outline-none focus:border-white/40'

  const commitTemplate = async (): Promise<void> => {
    if (template === null || template === settings.template) return setTemplate(null)
    await updateSettings({ template: template.trim() })
    setTemplate(null) // tampilkan nilai yang tersimpan (atau nilai lama jika ditolak)
  }

  return (
    <section className="mb-6 rounded-xl border border-line bg-surface p-4" aria-label={t('dl.settings')}>
      <h2 className="mb-3 text-sm font-semibold">{t('dl.settings')}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <span className={label}>{t('dl.folder')}</span>
          <div className="flex items-center gap-2">
            <div className={`${field} min-w-0 flex-1 truncate`} title={settings.directory}>
              {settings.directory}
            </div>
            <button onClick={() => void chooseDirectory()} className="shrink-0 rounded-full border border-white/30 px-4 py-1.5 text-sm hover:bg-white/10">
              {t('dl.change')}
            </button>
          </div>
        </div>

        <div>
          <span className={label}>{t('dl.format')}</span>
          <div role="radiogroup" aria-label={t('dl.format')} className="flex gap-2">
            {FORMATS.map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={settings.format === f}
                onClick={() => void updateSettings({ format: f })}
                className={`rounded-full px-4 py-1.5 text-sm uppercase transition-colors ${
                  settings.format === f ? 'bg-white text-black' : 'bg-elevated hover:bg-white/15'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className={label} htmlFor="dl-quality">
            {t('dl.quality')}
          </label>
          <select
            id="dl-quality"
            value={settings.quality}
            onChange={(e) => void updateSettings({ quality: Number(e.target.value) as DownloadQuality })}
            className={field}
          >
            {QUALITIES.map((q) => (
              <option key={q} value={q}>
                {q} kbps
              </option>
            ))}
          </select>
        </div>
        <p className="text-xs text-muted md:col-span-2">{t('dl.qualityHint')}</p>

        <div className="md:col-span-2">
          <label className={label} htmlFor="dl-template">
            {t('dl.template')}
          </label>
          <input
            id="dl-template"
            value={shown}
            maxLength={120}
            onChange={(e) => setTemplate(e.target.value)}
            onBlur={() => void commitTemplate()}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            className={`${field} w-full`}
          />
          <p className="mt-1 text-xs text-muted">{t('dl.templateHint')}</p>
          <p className="mt-1 truncate text-xs text-muted">
            {t('dl.preview')}: <span className="text-white">{previewName(shown, settings.format)}</span>
          </p>
        </div>

        <div>
          <label className={label} htmlFor="dl-conc">
            {t('dl.concurrency')}
          </label>
          <input
            id="dl-conc"
            type="number"
            min={1}
            max={8}
            value={settings.concurrency}
            onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              if (n >= 1 && n <= 8) void updateSettings({ concurrency: n })
            }}
            className={`${field} w-24`}
          />
        </div>
      </div>
    </section>
  )
}

export function DownloadsPage(): JSX.Element {
  const t = useT()
  const [tab, setTab] = useState<Tab>('active')
  const jobsMap = useDownloads((s) => s.jobs)
  const { pauseAll, resumeAll, clearFinished } = useDownloads.getState()

  const { active, done } = useMemo(() => {
    const all = [...jobsMap.values()]
    return {
      active: all.filter((j) => j.status !== 'done').sort((a, b) => a.createdAt - b.createdAt),
      done: all.filter((j) => j.status === 'done').sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
    }
  }, [jobsMap])

  const pill = (k: Tab, text: string, n: number): JSX.Element => (
    <button
      role="tab"
      aria-selected={tab === k}
      onClick={() => setTab(k)}
      className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
        tab === k ? 'bg-white text-black' : 'bg-elevated text-white hover:bg-white/15'
      }`}
    >
      {text} <span className="opacity-60">({n})</span>
    </button>
  )

  const outline = 'rounded-full border border-white/30 px-4 py-1.5 text-sm hover:bg-white/10 disabled:opacity-40'

  return (
    <PageShell
      title={t('dl.title')}
      actions={
        <button onClick={() => void window.api.downloadOpenDir()} className={`${outline} flex items-center gap-2`}>
          <FolderOpen size={16} /> {t('dl.openFolder')}
        </button>
      }
    >
      <SettingsCard />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex gap-2">
          {pill('active', t('dl.tab.active'), active.length)}
          {pill('done', t('dl.tab.done'), done.length)}
        </div>
        <div className="flex-1" />
        {tab === 'active' && (
          <>
            <button disabled={active.length === 0} onClick={() => void pauseAll()} className={outline}>
              {t('dl.pauseAll')}
            </button>
            <button disabled={active.length === 0} onClick={() => void resumeAll()} className={outline}>
              {t('dl.resumeAll')}
            </button>
          </>
        )}
        {tab === 'done' && (
          <button disabled={done.length === 0} onClick={() => void clearFinished()} className={outline}>
            {t('dl.clearFinished')}
          </button>
        )}
      </div>

      <div className="animate-fadeIn">
        {tab === 'active' &&
          (active.length === 0 ? <EmptyState text={t('dl.empty.active')} /> : active.map((j) => <ActiveRow key={j.id} job={j} />))}
        {tab === 'done' &&
          (done.length === 0 ? <EmptyState text={t('dl.empty.done')} /> : done.map((j) => <DoneRow key={j.id} job={j} all={done} />))}
      </div>
    </PageShell>
  )
}
