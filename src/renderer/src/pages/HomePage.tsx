import { useMemo } from 'react'
import type { Track } from '@shared/types'
import { ErrorBanner } from '../components/ErrorBanner'
import { EmptyState, PageShell, SectionsSkeleton } from '../components/PageShell'
import { SectionRow } from '../components/SectionRow'
import { Thumb } from '../components/Thumb'
import { TrackMenu } from '../components/TrackMenu'
import { useAsync } from '../hooks/useAsync'
import { useRecommendations } from '../hooks/useRecommendations'
import { useT } from '../store/lang'
import { usePlayer } from '../store/player'
import { useSearch } from '../store/search'
import { artistsText } from '../utils/format'

const CHIPS = ['home.chip1', 'home.chip2', 'home.chip3', 'home.chip4', 'home.chip5'] as const

/** Daftar lagu 3 kolom (4 baris) di bagian atas Beranda, gaya ytm-rs. */
function QuickPicks({ title, tracks }: { title: string; tracks: Track[] }): JSX.Element {
  const playTrack = usePlayer((s) => s.playTrack)
  return (
    <section className="mb-9 animate-fadeIn">
      <h2 className="mb-3 text-[28px] font-extrabold tracking-tight">{title}</h2>
      <div className="grid grid-cols-1 gap-x-6 md:grid-cols-2 xl:grid-cols-3">
        {tracks.map((tr, i) => (
          <div key={`${tr.id}-${i}`} className="group flex min-w-0 items-center gap-1 rounded-md hover:bg-white/10">
            <button onClick={() => playTrack(tr, tracks)} className="flex min-w-0 flex-1 items-center gap-3 p-2 text-left">
              <Thumb src={tr.thumbnail} className="h-12 w-12 shrink-0 rounded" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[15px] font-semibold">{tr.title}</div>
                <div className="truncate text-sm text-white/60">{artistsText(tr)}</div>
              </div>
            </button>
            <div className="shrink-0 pr-1 opacity-70 group-hover:opacity-100">
              <TrackMenu track={tr} />
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function HomePage(): JSX.Element {
  const t = useT()
  const submit = useSearch((s) => s.submit)
  const rec = useRecommendations()
  const { loading, data, error, reload } = useAsync('home', () => window.api.home(), 5 * 60_000)

  // Rak pertama yang isinya lagu dijadikan "Pilihan cepat"; sisanya tetap rak biasa.
  const { quick, quickTitle, rest } = useMemo(() => {
    if (!data) return { quick: [] as Track[], quickTitle: '', rest: [] }
    const idx = data.findIndex((s) => s.items.filter((i) => i.kind === 'track').length >= 4)
    if (idx < 0) return { quick: [] as Track[], quickTitle: '', rest: data }
    const tracks = data[idx].items.filter((i): i is Track => i.kind === 'track').slice(0, 12)
    return { quick: tracks, quickTitle: data[idx].title || '', rest: data.filter((_, i) => i !== idx) }
  }, [data])

  return (
    <PageShell>
      <div className="mb-6 flex flex-wrap gap-2">
        {CHIPS.map((k) => (
          <button
            key={k}
            onClick={() => void submit(t(k))}
            className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold transition-colors hover:bg-white/20"
          >
            {t(k)}
          </button>
        ))}
      </div>
      {loading && <SectionsSkeleton />}
      {error && <ErrorBanner error={error} onRetry={reload} />}
      {data && data.length === 0 && <EmptyState text={t('page.empty')} />}
      {rec.tracks.length > 0 && (
        <SectionRow
          section={{ title: t('home.recommended'), items: rec.tracks }}
          subtitle={rec.seeds[0] ? t('home.becauseOf', { a: rec.seeds[0].title }) : undefined}
        />
      )}
      {quick.length > 0 && <QuickPicks title={quickTitle || t('home.quick')} tracks={quick} />}
      {rest.map((section, i) => (
        <SectionRow key={`${i}-${section.title}`} section={section} />
      ))}
    </PageShell>
  )
}
