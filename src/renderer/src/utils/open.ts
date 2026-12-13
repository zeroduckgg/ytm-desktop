import type { Album, Artist, Playlist } from '@shared/types'
import { useNav } from '../store/nav'

/** Membuka halaman detail untuk kartu album / artis / playlist. */
export function openItem(item: Album | Artist | Playlist): void {
  const { navigate } = useNav.getState()
  if (item.kind === 'album') navigate({ name: 'album', id: item.id })
  else if (item.kind === 'artist') navigate({ name: 'artist', id: item.id })
  else navigate({ name: 'playlist', id: item.id })
}
