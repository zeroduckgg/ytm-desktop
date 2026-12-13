import type { Album, Artist, Playlist } from '@shared/types'
import { Thumb } from './Thumb'

type Item = Album | Artist | Playlist

interface Props {
  item: Item
  onOpen?: (item: Item) => void
}

function titleOf(item: Item): string {
  return item.kind === 'artist' ? item.name : item.title
}

function subtitleOf(item: Item): string {
  switch (item.kind) {
    case 'album':
      return [item.artist, item.year].filter(Boolean).join(' • ')
    case 'artist':
      return item.subtitle ?? ''
    case 'playlist':
      return [item.author, item.itemCount].filter(Boolean).join(' • ')
  }
}

export function MediaCard({ item, onOpen }: Props): JSX.Element {
  const round = item.kind === 'artist'
  const title = titleOf(item)

  return (
    <button
      onClick={() => onOpen?.(item)}
      title={title}
      className={`group block w-full min-w-0 animate-fadeIn rounded-2xl p-2.5 text-left outline-none transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/[0.06] focus-visible:bg-white/10 ${
        round ? 'text-center' : ''
      }`}
    >
      <Thumb
        src={item.thumbnail}
        rounded={round ? 'full' : 'xl'}
        className="aspect-square w-full transition-transform duration-200 group-hover:scale-[1.02]"
      />
      <div className="mt-2 truncate text-sm font-medium">{title}</div>
      <div className="truncate text-xs text-muted">{subtitleOf(item)}</div>
    </button>
  )
}
