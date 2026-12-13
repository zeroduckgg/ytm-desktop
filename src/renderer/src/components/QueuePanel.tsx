import { useEffect, useRef, useState } from 'react'
import { GripVertical, X } from 'lucide-react'
import { useT } from '../store/lang'
import { usePlayer } from '../store/player'
import { useUi } from '../store/ui'
import { artistsText, formatTime } from '../utils/format'
import { Thumb } from './Thumb'

/** Panel antrian di sisi kanan. Urutan bisa diubah dengan drag-and-drop (HTML5 DnD). */
export function QueuePanel({ embedded = false }: { embedded?: boolean } = {}): JSX.Element | null {
  const t = useT()
  const open = useUi((s) => s.queueOpen)
  const toggleQueue = useUi((s) => s.toggleQueue)
  const queue = usePlayer((s) => s.queue)
  const index = usePlayer((s) => s.index)
  const status = usePlayer((s) => s.status)
  const autoplay = usePlayer((s) => s.autoplay)
  const toggleAutoplay = usePlayer((s) => s.toggleAutoplay)
  const { playQueueIndex, moveInQueue, removeFromQueue } = usePlayer.getState()

  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const currentRef = useRef<HTMLLIElement>(null)

  useEffect(() => {
    if (open) currentRef.current?.scrollIntoView({ block: 'nearest' })
  }, [open, index])

  if (!open && !embedded) return null

  const endDrag = (): void => {
    setDragFrom(null)
    setOver(null)
  }

  return (
    <aside className={embedded ? 'flex min-h-0 flex-1 flex-col' : 'hidden w-80 shrink-0 flex-col border-l border-line bg-base md:flex'}>
      {!embedded && (
        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-lg font-bold">
            {t('queue.title')} <span className="text-sm font-normal text-muted">({queue.length})</span>
          </h2>
          <button onClick={toggleQueue} aria-label={t('common.dismiss')} className="rounded-full p-1 text-muted hover:text-white">
            <X size={18} />
          </button>
        </div>
      )}

      <label className="flex cursor-pointer items-center gap-3 px-4 py-2 text-sm text-white/80">
        <input type="checkbox" role="switch" checked={autoplay} onChange={toggleAutoplay} className="h-4 w-4 accent-accent" />
        <span title={t('queue.autoplayHint')}>{t('queue.autoplay')}</span>
      </label>

      {queue.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted">{t('queue.empty')}</p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto py-1" onDragLeave={(e) => e.currentTarget === e.target && setOver(null)}>
          {queue.map((track, i) => {
            const isCurrent = i === index
            const showLine = over === i && dragFrom !== null && dragFrom !== i
            const lineClass = showLine ? (dragFrom! > i ? 'border-t-accent' : 'border-b-accent') : 'border-transparent'
            return (
              <li
                key={`${i}-${track.id}`}
                ref={isCurrent ? currentRef : undefined}
                draggable
                onDragStart={(e) => {
                  setDragFrom(i)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', String(i))
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (over !== i) setOver(i)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragFrom !== null) moveInQueue(dragFrom, i)
                  endDrag()
                }}
                onDragEnd={endDrag}
                onDoubleClick={() => playQueueIndex(i)}
                className={`group flex items-center gap-2 border-y-2 px-2 py-1.5 ${lineClass} ${
                  isCurrent ? 'bg-white/10' : 'hover:bg-white/5'
                } ${dragFrom === i ? 'opacity-40' : ''}`}
              >
                <span title={t('queue.dragHint')} className="cursor-grab text-muted active:cursor-grabbing">
                  <GripVertical size={16} />
                </span>
                <button onClick={() => playQueueIndex(i)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                  <Thumb src={track.thumbnail} className="h-10 w-10 shrink-0" />
                  <span className="min-w-0">
                    <span className={`block truncate text-sm ${isCurrent ? 'font-semibold' : ''}`}>
                      {track.title}
                      {isCurrent && status === 'loading' ? ' …' : ''}
                    </span>
                    <span className="block truncate text-xs text-muted">{artistsText(track)}</span>
                  </span>
                </button>
                {track.durationSec ? <span className="shrink-0 text-xs tabular-nums text-muted">{formatTime(track.durationSec)}</span> : null}
                <button
                  onClick={() => removeFromQueue(i)}
                  aria-label={t('queue.remove')}
                  title={t('queue.remove')}
                  className="rounded-full p-1 text-muted opacity-0 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
                >
                  <X size={16} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
