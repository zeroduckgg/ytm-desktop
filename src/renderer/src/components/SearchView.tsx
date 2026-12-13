import { Music2, SearchX } from 'lucide-react'
import type { Album, Artist, Playlist, SearchType, Track } from '@shared/types'
import { useT } from '../store/lang'
import { useSearch } from '../store/search'
import { openItem } from '../utils/open'
import { ErrorBanner } from './ErrorBanner'
import { MediaCard } from './MediaCard'
import { GridSkeleton, ListSkeleton } from './Skeletons'
import { TrackRow } from './TrackRow'

const TABS: SearchType[] = ['song', 'album', 'artist', 'playlist']

export function SearchView(): JSX.Element {
  const t = useT()
  const type = useSearch((s) => s.type)
  const setType = useSearch((s) => s.setType)
  const submitted = useSearch((s) => s.submitted)
  const results = useSearch((s) => s.results)
  const loading = useSearch((s) => s.loading)
  const error = useSearch((s) => s.error)
  const submit = useSearch((s) => s.submit)

  const tracks = results.filter((r): r is Track => r.kind === 'track')
  const cards = results.filter((r): r is Album | Artist | Playlist => r.kind !== 'track')

  return (
    <div className="mx-auto w-full max-w-5xl px-6 pb-8">
      <div role="tablist" className="sticky top-0 z-10 -mx-6 flex gap-2 bg-base/95 px-6 py-3 backdrop-blur">
        {TABS.map((tab) => (
          <button
            key={tab}
            role="tab"
            aria-selected={type === tab}
            onClick={() => setType(tab)}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
              type === tab ? 'bg-white text-black' : 'bg-elevated text-white hover:bg-white/15'
            }`}
          >
            {t(`tab.${tab}`)}
          </button>
        ))}
      </div>

      <div className="mt-2">
        {!submitted && !loading && (
          <div className="flex animate-fadeIn flex-col items-center justify-center gap-3 py-24 text-center">
            <Music2 size={48} className="text-muted" />
            <h2 className="text-xl font-semibold">{t('search.hintTitle')}</h2>
            <p className="text-sm text-muted">{t('search.hintBody')}</p>
          </div>
        )}

        {error && <ErrorBanner error={error} onRetry={() => void submit(submitted)} />}

        {loading && (type === 'song' ? <ListSkeleton /> : <GridSkeleton />)}

        {!loading && !error && submitted && results.length === 0 && (
          <div className="flex animate-fadeIn flex-col items-center gap-2 py-20 text-center">
            <SearchX size={40} className="text-muted" />
            <h2 className="text-lg font-semibold">{t('search.noResults', { q: submitted })}</h2>
            <p className="text-sm text-muted">{t('search.noResultsHint')}</p>
          </div>
        )}

        {!loading && tracks.length > 0 && (
          <div className="animate-fadeIn">
            {tracks.map((track) => (
              <TrackRow key={track.id} track={track} context={tracks} />
            ))}
          </div>
        )}

        {!loading && cards.length > 0 && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2">
            {cards.map((item) => (
              <MediaCard key={`${item.kind}-${item.id}`} item={item} onOpen={openItem} />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
