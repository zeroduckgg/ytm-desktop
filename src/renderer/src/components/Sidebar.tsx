import { Compass, Download, Heart, Home, Library, Settings, SlidersHorizontal, WifiOff, type LucideIcon } from 'lucide-react'
import type { Key } from '../i18n/dictionary'
import { useLang, useT } from '../store/lang'
import { useActiveCount } from '../store/downloads'
import { useNav, useRoute, type Route } from '../store/nav'
import { useUi } from '../store/ui'

interface NavItem {
  key: Key
  icon: LucideIcon
  route: Route
  match: Array<Route['name']>
}

const ITEMS: NavItem[] = [
  { key: 'nav.home', icon: Home, route: { name: 'home' }, match: ['home', 'search'] },
  { key: 'nav.explore', icon: Compass, route: { name: 'explore' }, match: ['explore'] },
  { key: 'nav.library', icon: Library, route: { name: 'library' }, match: ['library', 'localPlaylist'] },
  { key: 'nav.downloads', icon: Download, route: { name: 'downloads' }, match: ['downloads'] }
]

const base = 'relative flex h-12 w-12 items-center justify-center rounded-xl transition-colors'

export function Sidebar(): JSX.Element {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const setLang = useLang((s) => s.setLang)
  const route = useRoute()
  const navigate = useNav((s) => s.navigate)
  const activeDownloads = useActiveCount()
  const setLibraryTab = useUi((s) => s.setLibraryTab)
  const toggleEq = useUi((s) => s.toggleEq)

  const openTab = (tab: 'favorites' | 'downloaded'): void => {
    setLibraryTab(tab)
    navigate({ name: 'library' })
  }

  return (
    <aside className="no-scrollbar flex w-[76px] shrink-0 flex-col items-center overflow-y-auto py-2">
      <nav className="flex flex-col items-center gap-1.5">
        {ITEMS.map(({ key, icon: Icon, route: target, match }) => {
          const active = match.includes(route.name)
          return (
            <button
              key={key}
              onClick={() => navigate(target)}
              aria-current={active ? 'page' : undefined}
              aria-label={t(key)}
              title={t(key)}
              className={`${base} ${active ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
            >
              <Icon size={22} />
              {key === 'nav.downloads' && activeDownloads > 0 && (
                <span className="absolute right-0.5 top-0.5 rounded-full bg-accent px-1.5 text-[10px] font-semibold tabular-nums text-white">
                  {activeDownloads}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      <div className="my-4 h-px w-9 bg-white/15" />

      <div className="flex flex-col items-center gap-3">
        <button
          onClick={() => openTab('favorites')}
          title={t('library.favorites')}
          aria-label={t('library.favorites')}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-b from-violet-400 to-pink-500 text-white shadow-md transition-transform hover:scale-105"
        >
          <Heart size={18} fill="currentColor" />
        </button>
        <button
          onClick={() => openTab('downloaded')}
          title={t('library.downloaded')}
          aria-label={t('library.downloaded')}
          className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-b from-yellow-300 to-fuchsia-500 text-white shadow-md transition-transform hover:scale-105"
        >
          <WifiOff size={18} />
        </button>
      </div>

      <div className="flex-1" />

      <button
        onClick={toggleEq}
        title={t('eq.toggle')}
        aria-label={t('eq.toggle')}
        className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-accent/25 text-white transition-colors hover:bg-accent/40"
      >
        <SlidersHorizontal size={20} />
      </button>
      <button
        onClick={() => setLang(lang === 'id' ? 'en' : 'id')}
        title={t('common.language')}
        className="mb-1 h-7 w-12 rounded-md text-[11px] font-semibold text-white/60 hover:bg-white/10 hover:text-white"
      >
        {lang.toUpperCase()}
      </button>
      <button
        onClick={() => navigate({ name: 'settings' })}
        aria-label={t('nav.settings')}
        title={t('nav.settings')}
        aria-current={route.name === 'settings' ? 'page' : undefined}
        className={`${base} ${route.name === 'settings' ? 'bg-white/15 text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'}`}
      >
        <Settings size={21} />
      </button>
    </aside>
  )
}
