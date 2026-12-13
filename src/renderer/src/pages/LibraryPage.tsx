import { useEffect, useMemo, useState } from 'react'
import { Heart, Link2, User, ListMusic, Loader2, Plus, Trash2, WifiOff } from 'lucide-react'
import { FilterBox } from '../components/FilterBox'
import { EmptyState, PageShell } from '../components/PageShell'
import { PlayButtons } from '../components/PlayButtons'
import { Thumb } from '../components/Thumb'
import { TrackRow } from '../components/TrackRow'
import { useT } from '../store/lang'
import { useLibrary } from '../store/library'
import { useDownloads } from '../store/downloads'
import { useNav } from '../store/nav'
import { useUi } from '../store/ui'
import { filterTracks } from '../utils/filter'

type Tab = 'favorites' | 'playlists' | 'downloaded' | 'history'

export function LibraryPage(): JSX.Element {
  const t = useT()
  const tab = useUi((s) => s.libraryTab)
  const setTab = useUi((s) => s.setLibraryTab)
  const favorites = useLibrary((s) => s.favorites)
  const playlists = useLibrary((s) => s.playlists)
  const createPlaylist = useLibrary((s) => s.createPlaylist)
  const navigate = useNav((s) => s.navigate)
  const [name, setName] = useState('')
  const history = useLibrary((s) => s.history)
  const refreshHistory = useLibrary((s) => s.refreshHistory)
  const [q, setQ] = useState('')
  useEffect(() => setQ(''), [tab])
  const jobs = useDownloads((s) => s.jobs)
  // Lagu yang sudah selesai diunduh dan filenya masih ada, terbaru dulu, tanpa duplikat.
  const downloaded = useMemo(() => {
    const seen = new Set<string>()
    return [...jobs.values()]
      .filter((j) => j.status === 'done' && !j.fileMissing)
      .sort((a, b) => (b.finishedAt ?? 0) - (a.finishedAt ?? 0))
      .filter((j) => (seen.has(j.track.id) ? false : (seen.add(j.track.id), true)))
      .map((j) => j.track)
  }, [jobs])
  // Artis dari Favorit dan Riwayat (yang punya ID kanal), diurutkan menurut jumlah lagu.
  const artists = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number; thumb?: string }>()
    for (const tr of [...favorites, ...history]) {
      for (const a of tr.artists) {
        if (!a.id) continue
        const cur = map.get(a.id)
        if (cur) cur.count++
        else map.set(a.id, { id: a.id, name: a.name, count: 1, thumb: tr.thumbnail })
      }
    }
    return [...map.values()].sort((x, y) => y.count - x.count).slice(0, 120)
  }, [favorites, history])
  const dlShown = filterTracks(downloaded, q)
  const favShown = filterTracks(favorites, q)
  const histShown = filterTracks(history, q)
  const [link, setLink] = useState('')
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    if (tab === 'history') void refreshHistory()
  }, [tab, refreshHistory])

  const doImport = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!link.trim() || importing) return
    setImporting(true)
    const created = await useLibrary.getState().importPlaylist(link)
    setImporting(false)
    if (created) {
      setLink('')
      navigate({ name: 'localPlaylist', id: created.id })
    }
  }

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    const created = await createPlaylist(n)
    if (created) setName('')
  }

  return (
    <PageShell title={t('library.title')}>
      <div role="tablist" className="mb-6 flex gap-2">
        {(['playlists', 'favorites', 'artists', 'downloaded', 'history'] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
              tab === k ? 'bg-white font-semibold text-black' : 'bg-white/10 font-medium text-white hover:bg-white/20'
            }`}
          >
            {t(
              k === 'favorites'
                ? 'library.favorites'
                : k === 'playlists'
                  ? 'library.playlists'
                  : k === 'artists'
                    ? 'library.artists'
                  : k === 'downloaded'
                    ? 'library.downloaded'
                    : 'library.history'
            )}
          </button>
        ))}
      </div>

      {tab === 'favorites' && (
        <div className="animate-fadeIn">
          {favorites.length === 0 ? (
            <EmptyState text={t('library.emptyFav')} />
          ) : (
            <>
              <div className="mb-4">
                <PlayButtons tracks={favShown} />
              </div>
              <FilterBox value={q} onChange={setQ} />
              {favShown.map((track) => (
                <TrackRow key={track.id} track={track} context={favShown} />
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'playlists' && (
        <div className="animate-fadeIn">
          <form onSubmit={(e) => void submit(e)} className="mb-6 flex max-w-md items-center gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              placeholder={t('library.newPlaylist')}
              className="min-w-0 flex-1 rounded-full border border-line bg-elevated px-4 py-2 text-sm outline-none focus:border-white/40"
            />
            <button
              type="submit"
              disabled={!name.trim()}
              className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
            >
              <Plus size={16} /> {t('menu.create')}
            </button>
          </form>

          <form onSubmit={(e) => void doImport(e)} className="mb-6 flex max-w-xl items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Link2 size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                maxLength={500}
                placeholder={t('library.importPlaceholder')}
                aria-label={t('library.import')}
                className="w-full rounded-full border border-line bg-elevated py-2 pl-9 pr-4 text-sm outline-none focus:border-white/40"
              />
            </div>
            <button
              type="submit"
              disabled={!link.trim() || importing}
              className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/30 px-4 py-2 text-sm font-semibold hover:bg-white/10 disabled:opacity-40"
            >
              {importing ? <Loader2 size={16} className="animate-spin" /> : null} {importing ? t('library.importing') : t('library.import')}
            </button>
          </form>

          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {([
              { tab: 'favorites', label: t('library.favorites'), sub: t('library.songCount', { n: favorites.length }), grad: 'from-violet-400 to-pink-500', Icon: Heart },
              { tab: 'downloaded', label: t('library.downloaded'), sub: t('library.songCount', { n: downloaded.length }), grad: 'from-yellow-300 to-fuchsia-500', Icon: WifiOff }
            ] as const).map(({ tab: k, label, sub, grad, Icon }) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className="group rounded-lg p-2 text-left outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/10"
              >
                <div className={`flex aspect-square w-full items-center justify-center rounded-md bg-gradient-to-b ${grad} text-white`}>
                  <Icon size={56} fill={k === 'favorites' ? 'currentColor' : 'none'} />
                </div>
                <div className="mt-2 truncate text-sm font-semibold">{label}</div>
                <div className="truncate text-xs text-muted">{sub}</div>
              </button>
            ))}
            {playlists.map((p) => (
              <button
                key={p.id}
                onClick={() => navigate({ name: 'localPlaylist', id: p.id })}
                className="group rounded-lg p-2 text-left outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/10"
              >
                {p.cover ? (
                  <Thumb src={p.cover} className="aspect-square w-full" />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-md bg-elevated text-muted">
                    <ListMusic size={36} />
                  </div>
                )}
                <div className="mt-2 truncate text-sm font-semibold">{p.name}</div>
                <div className="truncate text-xs text-muted">{t('library.songCount', { n: p.count })}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'artists' && (
        <div className="animate-fadeIn">
          {artists.length === 0 ? (
            <EmptyState text={t('library.emptyArtists')} />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
              {artists.map((a) => (
                <button
                  key={a.id}
                  onClick={() => navigate({ name: 'artist', id: a.id })}
                  className="rounded-lg p-2 text-center outline-none transition-colors hover:bg-white/5 focus-visible:bg-white/10"
                >
                  {a.thumb ? (
                    <Thumb src={a.thumb} className="mx-auto aspect-square w-full rounded-full" />
                  ) : (
                    <div className="mx-auto flex aspect-square w-full items-center justify-center rounded-full bg-elevated text-muted">
                      <User size={36} />
                    </div>
                  )}
                  <div className="mt-2 truncate text-sm font-semibold">{a.name}</div>
                  <div className="truncate text-xs text-muted">{t('library.songCount', { n: a.count })}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'downloaded' && (
        <div className="animate-fadeIn">
          {downloaded.length === 0 ? (
            <EmptyState text={t('library.emptyDownloaded')} />
          ) : (
            <>
              <div className="mb-2 text-sm text-muted">{t('library.offlineCount', { n: downloaded.length })}</div>
              <div className="mb-4">
                <PlayButtons tracks={dlShown} />
              </div>
              <FilterBox value={q} onChange={setQ} />
              {dlShown.map((track) => (
                <TrackRow key={track.id} track={track} context={dlShown} />
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="animate-fadeIn">
          {history.length === 0 ? (
            <EmptyState text={t('library.emptyHistory')} />
          ) : (
            <>
              <div className="mb-4 flex items-center gap-3">
                <PlayButtons tracks={history} />
                <div className="flex-1" />
                <button
                  onClick={() => void useLibrary.getState().clearHistory()}
                  className="flex items-center gap-2 rounded-full border border-white/30 px-4 py-2 text-sm hover:bg-white/10"
                >
                  <Trash2 size={16} /> {t('library.clearHistory')}
                </button>
              </div>
              <FilterBox value={q} onChange={setQ} />
              {histShown.map((track) => (
                <TrackRow key={track.id} track={track} context={histShown} />
              ))}
            </>
          )}
        </div>
      )}
    </PageShell>
  )
}
