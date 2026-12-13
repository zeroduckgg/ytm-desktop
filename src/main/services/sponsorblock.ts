import { createHash } from 'node:crypto'
import { appFetch } from './netProxy'

export interface SkipSegment {
  start: number
  end: number
}

const API = 'https://sponsor.ajay.app/api/skipSegments'
const cache = new Map<string, SkipSegment[]>()
const CACHE_MAX = 200

/**
 * Segmen non-musik (kategori music_offtopic) dari SponsorBlock. Memakai API "hash prefix" 4 karakter:
 * server tidak pernah melihat ID video yang sebenarnya diputar.
 */
export async function getSegments(videoId: string): Promise<SkipSegment[]> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return []
  const hit = cache.get(videoId)
  if (hit) return hit
  const prefix = createHash('sha256').update(videoId).digest('hex').slice(0, 4)
  const url = `${API}/${prefix}?categories=${encodeURIComponent('["music_offtopic"]')}&actionTypes=${encodeURIComponent('["skip"]')}`
  let out: SkipSegment[] = []
  try {
    const res = await appFetch(url, { headers: { 'User-Agent': 'YTM-Desktop (personal client)' }, signal: AbortSignal.timeout(8000) })
    if (res.ok) out = parseSegments(await res.json(), videoId)
    else if (res.status !== 404) return [] // gangguan sementara: jangan di-cache
  } catch {
    return []
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
  cache.set(videoId, out)
  return out
}

/** Murni (mudah diuji): ambil segmen milik videoId dari respons hash-prefix. */
export function parseSegments(data: unknown, videoId: string): SkipSegment[] {
  if (!Array.isArray(data)) return []
  const out: SkipSegment[] = []
  for (const entry of data) {
    if (!entry || typeof entry !== 'object' || (entry as { videoID?: unknown }).videoID !== videoId) continue
    const segs = (entry as { segments?: unknown }).segments
    if (!Array.isArray(segs)) continue
    for (const s of segs) {
      const seg = (s as { segment?: unknown })?.segment
      if (!Array.isArray(seg) || seg.length < 2) continue
      const [a, b] = seg as unknown[]
      if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b > a && b - a < 3600) {
        out.push({ start: a, end: b })
      }
    }
  }
  return out.sort((x, y) => x.start - y.start)
}
