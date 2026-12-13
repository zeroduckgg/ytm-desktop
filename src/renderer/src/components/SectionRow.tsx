import { useRef } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Section, Track } from '@shared/types'
import { openItem } from '../utils/open'
import { MediaCard } from './MediaCard'
import { TrackCard } from './TrackCard'

const arrow = 'rounded-full p-1.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white'

/** Satu rak horizontal (carousel) berisi lagu/album/artis/playlist, dengan tombol geser kiri/kanan. */
export function SectionRow({ section, subtitle }: { section: Section; subtitle?: string }): JSX.Element {
  const tracks = section.items.filter((i): i is Track => i.kind === 'track')
  const scroller = useRef<HTMLDivElement>(null)
  const scrollBy = (dir: -1 | 1): void => {
    const el = scroller.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: 'smooth' })
  }

  return (
    <section className="mb-9 animate-fadeIn">
      <div className="mb-3 flex items-center justify-between gap-3">
        {section.title ? (
          <div className="min-w-0">
            {subtitle && <div className="truncate text-xs font-semibold uppercase tracking-wider text-white/50">{subtitle}</div>}
            <h2 className="truncate text-[28px] font-extrabold leading-tight tracking-tight">{section.title}</h2>
          </div>
        ) : (
          <span />
        )}
        <div className="flex shrink-0 items-center">
          <button onClick={() => scrollBy(-1)} aria-label="←" className={arrow}>
            <ChevronLeft size={20} />
          </button>
          <button onClick={() => scrollBy(1)} aria-label="→" className={arrow}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
      <div ref={scroller} className="-mx-2 flex gap-1 overflow-x-auto px-2 pb-2">
        {section.items.map((item, i) => (
          <div key={`${i}-${item.kind}-${item.id}`} className="w-[190px] shrink-0">
            {item.kind === 'track' ? (
              <TrackCard track={item} context={tracks} />
            ) : (
              <MediaCard item={item} onOpen={openItem} />
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
