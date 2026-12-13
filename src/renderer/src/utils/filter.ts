import type { Track } from '@shared/types'

/** Saring daftar lagu dengan kata kunci (judul, artis, album); semua kata harus cocok. */
export function filterTracks(tracks: Track[], query: string): Track[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return tracks
  return tracks.filter((t) => {
    const hay = `${t.title} ${t.artists.map((a) => a.name).join(' ')} ${t.album?.name ?? ''}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}
