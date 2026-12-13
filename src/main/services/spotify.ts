import { AppException } from './errors'
import { appFetch } from './netProxy'

export interface SpotifyTrack {
  title: string
  artist: string
}
export interface SpotifyPlaylist {
  name: string
  tracks: SpotifyTrack[]
}

/** ID playlist Spotify (22 karakter) dari tautan open.spotify.com/playlist/<id> atau spotify:playlist:<id>; null bila bukan. */
export function parseSpotifyPlaylistId(input: string): string | null {
  const s = input.trim()
  const uri = /^spotify:playlist:([A-Za-z0-9]{22})$/.exec(s)
  if (uri) return uri[1]
  try {
    const u = new URL(s)
    if (u.protocol !== 'https:' || u.hostname !== 'open.spotify.com') return null
    const m = /^\/(?:intl-[a-z-]+\/)?(?:embed\/)?playlist\/([A-Za-z0-9]{22})\/?$/.exec(u.pathname)
    return m ? m[1] : null
  } catch {
    return null
  }
}

/**
 * Membaca daftar lagu dari halaman embed publik playlist (tanpa login dan tanpa API key). Struktur halaman tidak
 * dijamin stabil dan hanya memuat sekitar 100 lagu pertama; pencarian data dibuat longgar (DFS) agar tahan perubahan kecil.
 */
export function parseEmbedHtml(html: string): SpotifyPlaylist | null {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html)
  if (!m) return null
  let data: unknown
  try {
    data = JSON.parse(m[1])
  } catch {
    return null
  }
  let list: unknown[] | null = null
  let name = ''
  const walk = (node: unknown, depth: number): void => {
    if (!node || typeof node !== 'object' || depth > 10 || list) return
    const o = node as Record<string, unknown>
    if (Array.isArray(o.trackList)) {
      list = o.trackList
      if (typeof o.name === 'string') name = o.name
      else if (typeof o.title === 'string') name = o.title
      return
    }
    for (const v of Object.values(o)) walk(v, depth + 1)
  }
  walk(data, 0)
  if (!list) return null
  const tracks: SpotifyTrack[] = []
  for (const t of list as Array<Record<string, unknown>>) {
    const title = typeof t?.title === 'string' ? t.title.trim() : ''
    const artist = typeof t?.subtitle === 'string' ? t.subtitle.replace(/ /g, ' ').trim() : ''
    if (title) tracks.push({ title: title.slice(0, 200), artist: artist.slice(0, 200) })
  }
  return tracks.length ? { name: name.trim().slice(0, 80) || 'Spotify playlist', tracks: tracks.slice(0, 100) } : null
}

export async function fetchSpotifyPlaylist(id: string): Promise<SpotifyPlaylist> {
  if (!/^[A-Za-z0-9]{22}$/.test(id)) throw new AppException('INVALID_INPUT', 'Bad Spotify id')
  let res: Response
  try {
    res = await appFetch(`https://open.spotify.com/embed/playlist/${id}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Accept-Language': 'en' },
      signal: AbortSignal.timeout(15_000)
    })
  } catch (e) {
    throw new AppException('OFFLINE', e instanceof Error ? e.message : String(e))
  }
  if (!res.ok) throw new AppException('UNAVAILABLE', `Spotify ${res.status}`)
  const pl = parseEmbedHtml(await res.text())
  if (!pl) throw new AppException('UNAVAILABLE', 'Playlist is private or unreadable')
  return pl
}
