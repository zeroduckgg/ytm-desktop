import type { DetailPage as Detail } from '@shared/types'
import { ErrorBanner } from '../components/ErrorBanner'
import { FilterBox } from '../components/FilterBox'
import { EmptyState, PageShell } from '../components/PageShell'
import { PlayButtons } from '../components/PlayButtons'
import { SectionRow } from '../components/SectionRow'
import { ListSkeleton } from '../components/Skeletons'
import { Thumb } from '../components/Thumb'
import { TrackRow } from '../components/TrackRow'
import { useAsync } from '../hooks/useAsync'
import { useState } from 'react'
import { useT } from '../store/lang'
import { filterTracks } from '../utils/filter'

interface Props {
  kind: 'album' | 'playlist' | 'artist'
  id: string
}

/** Halaman detail untuk album, playlist YouTube, dan artis. */
export function DetailPage({ kind, id }: Props): JSX.Element {
  const t = useT()
  const [q, setQ] = useState('')
  const { loading, data, error, reload } = useAsync<Detail>(
    `${kind}:${id}`,
    () => (kind === 'album' ? window.api.album(id) : kind === 'playlist' ? window.api.playlist(id) : window.api.artist(id)),
    5 * 60_000
  )

  return (
    <PageShell>
      {error && <ErrorBanner error={error} onRetry={reload} />}

      {loading && (
        <div aria-busy="true">
          <div className="mb-8 flex items-end gap-6">
            <div className="skeleton h-52 w-52 shrink-0" />
            <div className="flex-1 space-y-3">
              <div className="skeleton h-4 w-20" />
              <div className="skeleton h-8 w-1/2" />
              <div className="skeleton h-4 w-1/3" />
            </div>
          </div>
          <ListSkeleton />
        </div>
      )}

      {data && (
        <div className="animate-fadeIn">
          <div className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-end">
            <Thumb
              src={data.thumbnail}
              rounded={kind === 'artist' ? 'full' : 'xl'}
              className="h-44 w-44 shrink-0 shadow-2xl sm:h-52 sm:w-52"
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t(`detail.kind.${kind}`)}</div>
              <h1 className="mt-1 text-3xl font-bold leading-tight sm:text-4xl">{data.title}</h1>
              {data.subtitle && <div className="mt-2 text-sm text-muted">{data.subtitle}</div>}
              {data.description && <p className="mt-3 line-clamp-3 max-w-2xl text-sm text-muted">{data.description}</p>}
              <div className="mt-5">
                <PlayButtons tracks={data.tracks} />
              </div>
            </div>
          </div>

          {data.tracks.length > 0 ? (
            <section className="mb-10">
              {kind === 'artist' && <h2 className="mb-2 text-lg font-semibold">{t('detail.songs')}</h2>}
              {data.tracks.length > 6 && <FilterBox value={q} onChange={setQ} />}
              {filterTracks(data.tracks, q).map((track, i) => (
                <TrackRow key={`${i}-${track.id}`} track={track} context={filterTracks(data.tracks, q)} />
              ))}
            </section>
          ) : (
            kind !== 'artist' && <EmptyState text={t('detail.noTracks')} />
          )}

          {data.sections.map((section, i) => (
            <SectionRow key={`${i}-${section.title}`} section={section} />
          ))}
        </div>
      )}
    </PageShell>
  )
}
