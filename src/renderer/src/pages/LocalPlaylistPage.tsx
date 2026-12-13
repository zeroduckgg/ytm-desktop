import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { ErrorBanner } from '../components/ErrorBanner'
import { EmptyState, PageShell } from '../components/PageShell'
import { FilterBox } from '../components/FilterBox'
import { PlayButtons } from '../components/PlayButtons'
import { ListSkeleton } from '../components/Skeletons'
import { TrackRow } from '../components/TrackRow'
import { useAsync } from '../hooks/useAsync'
import { filterTracks } from '../utils/filter'
import { useT } from '../store/lang'
import { useLibrary } from '../store/library'
import { useNav } from '../store/nav'

export function LocalPlaylistPage({ id }: { id: number }): JSX.Element {
  const [q, setQ] = useState('')
  const t = useT()
  const { loading, data, error, reload } = useAsync(`local:${id}`, () => window.api.playlistGet(id))
  const { renamePlaylist, deletePlaylist, removeFromPlaylist } = useLibrary.getState()
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')

  const startEdit = (): void => {
    setName(data?.name ?? '')
    setEditing(true)
  }

  const saveName = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (await renamePlaylist(id, n)) {
      setEditing(false)
      reload()
    }
  }

  const remove = async (): Promise<void> => {
    if (!data || !window.confirm(t('library.confirmDelete', { name: data.name }))) return
    if (await deletePlaylist(id)) useNav.getState().navigate({ name: 'library' })
  }

  return (
    <PageShell>
      {error && <ErrorBanner error={error} onRetry={reload} />}
      {loading && <ListSkeleton />}

      {data && (
        <div className="animate-fadeIn">
          <div className="mb-6">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">{t('detail.kind.playlist')}</div>
            {editing ? (
              <form onSubmit={(e) => void saveName(e)} className="mt-2 flex max-w-lg items-center gap-2">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={80}
                  ref={(el) => el?.focus()}
                  className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-2 text-xl font-bold outline-none focus:border-white/40"
                />
                <button type="submit" disabled={!name.trim()} className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-40">
                  {t('library.save')}
                </button>
                <button type="button" onClick={() => setEditing(false)} className="rounded-full px-3 py-2 text-sm text-muted hover:text-white">
                  {t('library.cancel')}
                </button>
              </form>
            ) : (
              <h1 className="mt-1 text-3xl font-bold">{data.name}</h1>
            )}
            <div className="mt-1 text-sm text-muted">{t('library.songCount', { n: data.tracks.length })}</div>

            <div className="mt-5 flex flex-wrap items-center gap-4">
              <PlayButtons tracks={data.tracks} />
              <button onClick={startEdit} className="flex items-center gap-1.5 text-sm text-muted hover:text-white">
                <Pencil size={15} /> {t('library.rename')}
              </button>
              <button onClick={() => void remove()} className="flex items-center gap-1.5 text-sm text-muted hover:text-red-400">
                <Trash2 size={15} /> {t('library.delete')}
              </button>
            </div>
          </div>

          {data.tracks.length === 0 ? (
            <EmptyState text={t('library.emptyPlaylist')} />
          ) : (
            <>
              <FilterBox value={q} onChange={setQ} />
              {filterTracks(data.tracks, q).map((track) => (
                <TrackRow
                  key={track.id}
                  track={track}
                  context={filterTracks(data.tracks, q)}
                  onRemove={() => {
                    void removeFromPlaylist(id, track.id).then((ok) => ok && reload())
                  }}
                />
              ))}
            </>
          )}
        </div>
      )}
    </PageShell>
  )
}
