import { X } from 'lucide-react'
import { useT } from '../store/lang'
import { useUi } from '../store/ui'
import { LyricsView } from './LyricsView'

export function LyricsPanel(): JSX.Element | null {
  const t = useT()
  const open = useUi((s) => s.lyricsOpen)
  const toggle = useUi((s) => s.toggleLyrics)
  if (!open) return null

  return (
    <aside className="hidden w-96 shrink-0 flex-col border-l border-line bg-base md:flex">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="min-w-0 truncate text-sm font-semibold">{t('lyrics.title')}</h2>
        <button onClick={toggle} aria-label={t('common.dismiss')} className="rounded-full p-1 text-muted hover:text-white">
          <X size={18} />
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <LyricsView />
      </div>
      <div className="border-t border-line px-4 py-2 text-[11px] text-muted">{t('lyrics.source')}</div>
    </aside>
  )
}
