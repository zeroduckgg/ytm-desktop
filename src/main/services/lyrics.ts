import type { LyricLine, Lyrics, Track } from '../../shared/types'
import { AppException } from './errors'
import { appFetch } from './netProxy'

/**
 * Lirik dari LRCLIB (https://lrclib.net) — layanan terbuka tanpa API key.
 * Hasil di-cache di memori per lagu.
 */
const BASE = 'https://lrclib.net/api'
const UA = 'YTM-Desktop (personal client)'
const cache = new Map<string, Lyrics>()

interface LrcRecord {
  trackName?: string
  artistName?: string
  duration?: number
  instrumental?: boolean
  plainLyrics?: string | null
  syncedLyrics?: string | null
}

/** Mem-parsing format LRC: "[mm:ss.xx] teks" (boleh banyak timestamp per baris). */
export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]
    if (stamps.length === 0) continue
    const text = raw.replace(/\[[^\]]*\]/g, '').trim()
    for (const m of stamps) {
      const frac = m[3] ? Number(`0.${m[3]}`) : 0
      out.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text })
    }
  }
  return out.sort((a, b) => a.t - b.t)
}

/** Buang sufiks umum judul YouTube yang membuat pencarian meleset: "(Official Video)", "[Lyrics]", dst. */
function cleanTitle(title: string): string {
  return title
    .replace(/[([](?:official|lyrics?|lyric video|audio|video|music video|hd|hq|remaster(?:ed)?|live)[^)\]]*[)\]]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

async function getJson<T>(url: string): Promise<T | null> {
  let res: Response
  try {
    res = await appFetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12_000) })
  } catch (e) {
    throw new AppException('OFFLINE', e instanceof Error ? e.message : String(e))
  }
  if (res.status === 404) return null
  if (!res.ok) throw new AppException(res.status === 429 ? 'RATE_LIMITED' : 'UNKNOWN', `LRCLIB HTTP ${res.status}`)
  return (await res.json()) as T
}

function toLyrics(r: LrcRecord): Lyrics {
  const synced = r.syncedLyrics ? parseLrc(r.syncedLyrics) : []
  return {
    synced: synced.length > 0 ? synced : null,
    plain: r.plainLyrics?.trim() || null,
    instrumental: Boolean(r.instrumental)
  }
}

export async function getLyrics(track: Track): Promise<Lyrics> {
  const cached = cache.get(track.id)
  if (cached) return cached

  const title = cleanTitle(track.title)
  const artist = track.artists[0]?.name ?? ''
  const dur = track.durationSec ? Math.round(track.durationSec) : undefined

  const q = new URLSearchParams({ track_name: title, artist_name: artist })
  if (track.album?.name) q.set('album_name', track.album.name)
  if (dur) q.set('duration', String(dur))

  let found: LrcRecord | null = await getJson<LrcRecord>(`${BASE}/get?${q}`)

  if (!found || (!found.syncedLyrics && !found.plainLyrics && !found.instrumental)) {
    // Pencarian longgar; pilih yang durasinya paling dekat dan punya lirik sinkron.
    const list = (await getJson<LrcRecord[]>(`${BASE}/search?${new URLSearchParams({ track_name: title, artist_name: artist })}`)) ?? []
    const usable = list.filter((r) => r.syncedLyrics || r.plainLyrics)
    const close = dur ? usable.filter((r) => typeof r.duration === 'number' && Math.abs(r.duration - dur) <= 5) : usable
    const pool = close.length > 0 ? close : []
    found = pool.find((r) => r.syncedLyrics) ?? pool[0] ?? null
  }

  const result: Lyrics = found ? toLyrics(found) : { synced: null, plain: null, instrumental: false }
  if (cache.size >= 100) cache.delete(cache.keys().next().value as string)
  cache.set(track.id, result)
  return result
}
