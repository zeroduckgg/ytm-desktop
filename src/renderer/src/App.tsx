import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, RotateCw } from 'lucide-react'
import { clearAsyncCache } from './hooks/useAsync'
import { PlayerBar } from './components/PlayerBar'
import { EqualizerPanel } from './components/EqualizerPanel'
import { NowPlaying } from './components/NowPlaying'
import { LyricsPanel } from './components/LyricsPanel'
import { QueuePanel } from './components/QueuePanel'
import { SearchBar } from './components/SearchBar'
import { SearchView } from './components/SearchView'
import { Sidebar } from './components/Sidebar'
import { Toaster } from './components/Toaster'
import { HomePage } from './pages/HomePage'
import { useMainBridge } from './hooks/useMainBridge'
import { useSleepTimer } from './hooks/useSleepTimer'
import { useLang, useT } from './store/lang'
import { useDownloads } from './store/downloads'
import { useLibrary } from './store/library'
import { useNav, useRoute, type Route } from './store/nav'
import { usePlayer } from './store/player'
import { useUi } from './store/ui'

// Halaman selain Beranda dimuat saat dibuka (code-splitting) -> memori awal lebih kecil.
const DetailPage = lazy(() => import('./pages/DetailPage').then((m) => ({ default: m.DetailPage })))
const DownloadsPage = lazy(() => import('./pages/DownloadsPage').then((m) => ({ default: m.DownloadsPage })))
const ExplorePage = lazy(() => import('./pages/ExplorePage').then((m) => ({ default: m.ExplorePage })))
const LibraryPage = lazy(() => import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage })))
const LocalPlaylistPage = lazy(() => import('./pages/LocalPlaylistPage').then((m) => ({ default: m.LocalPlaylistPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))

function Page({ route }: { route: Route }): JSX.Element {
  switch (route.name) {
    case 'home':
      return <HomePage />
    case 'explore':
      return <ExplorePage />
    case 'search':
      return <SearchView />
    case 'library':
      return <LibraryPage />
    case 'downloads':
      return <DownloadsPage />
    case 'settings':
      return <SettingsPage />
    case 'album':
      return <DetailPage key={route.id} kind="album" id={route.id} />
    case 'artist':
      return <DetailPage key={route.id} kind="artist" id={route.id} />
    case 'playlist':
      return <DetailPage key={route.id} kind="playlist" id={route.id} />
    case 'localPlaylist':
      return <LocalPlaylistPage key={route.id} id={route.id} />
  }
}

export default function App(): JSX.Element {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const route = useRoute()
  const canBack = useNav((s) => s.pos > 0)
  const canForward = useNav((s) => s.pos < s.stack.length - 1)
  const { back, forward } = useNav.getState()
  const scrollRef = useRef<HTMLDivElement>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const reloadPage = (): void => {
    clearAsyncCache()
    setReloadKey((n) => n + 1)
  }
  const reloadPageRef = useRef(reloadPage)
  reloadPageRef.current = reloadPage
  const nowPlaying = useUi((s) => s.nowPlayingOpen)
  useMainBridge()
  useSleepTimer()
  // Halaman awal sesuai pengaturan (hanya bila pengguna belum berpindah halaman).
  useEffect(() => {
    void window.api.appSettingsGet().then((r) => {
      const nav = useNav.getState()
      if (r.ok && r.data.startPage !== 'home' && nav.stack.length === 1) nav.navigate({ name: r.data.startPage })
    })
  }, [])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  // Muat Favorit & playlist lokal sekali saat start.
  useEffect(() => {
    void useLibrary.getState().load()
    void useDownloads.getState().init()
  }, [])

  // Kembali ke atas saat pindah halaman.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 })
  }, [route])

  // Media keys global (Play/Pause, Next, Prev, Stop) dikirim dari main process.
  useEffect(() => window.api.onMediaKey((cmd) => usePlayer.getState().handleMediaCommand(cmd)), [])

  // Spasi = play/pause (kecuali saat mengetik / fokus di tombol). Alt+←/→ = kembali/maju.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      if (e.code === 'Space' && !typing && !(el instanceof HTMLButtonElement) && el?.getAttribute('role') !== 'button') {
        e.preventDefault()
        usePlayer.getState().togglePlay()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r' && !e.shiftKey) {
        e.preventDefault()
        reloadPageRef.current()
      } else if (e.altKey && e.key === 'ArrowLeft') {
        useNav.getState().back()
      } else if (e.altKey && e.key === 'ArrowRight') {
        useNav.getState().forward()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const navBtn = 'rounded-full p-1.5 text-muted transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent'

  return (
    <div className="flex h-full flex-col">
      <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="drag flex h-14 shrink-0 items-center gap-3 pl-3 pr-[150px]">
        <div className="flex w-[52px] shrink-0 items-center justify-center" title={t('app.name')}>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-xs text-white">▶</div>
        </div>
        <div className="no-drag flex shrink-0 items-center gap-0.5">
          <button onClick={back} disabled={!canBack} aria-label={t('nav.back')} title={`${t('nav.back')} (Alt+←)`} className={navBtn}>
            <ChevronLeft size={22} />
          </button>
          <button onClick={forward} disabled={!canForward} aria-label={t('nav.forward')} title={`${t('nav.forward')} (Alt+→)`} className={navBtn}>
            <ChevronRight size={22} />
          </button>
          <button onClick={reloadPage} aria-label={t('nav.reload')} title={`${t('nav.reload')} (Ctrl+R)`} className={navBtn}>
            <RotateCw size={18} />
          </button>
        </div>
        <div className="no-drag flex flex-1 justify-start">
          <SearchBar />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            <Suspense fallback={<div className="p-6"><div className="skeleton h-6 w-48" /></div>}>
              <Page key={reloadKey} route={route} />
            </Suspense>
          </div>
        </main>
        {!nowPlaying && <QueuePanel />}
        {!nowPlaying && <LyricsPanel />}
      </div>
      <NowPlaying />
      </div>
      <PlayerBar />
      <EqualizerPanel />
      <Toaster />
    </div>
  )
}
