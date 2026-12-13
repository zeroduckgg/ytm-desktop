import { AppException } from './errors'
import { appFetch } from './netProxy'
import type { ScrobbleMeta } from './scrobbleCore'

const API = 'https://api.listenbrainz.org/1'
const UA = 'YTM-Desktop (personal client)'

export const isValidToken = (t: string): boolean => /^[A-Za-z0-9-]{20,64}$/.test(t)

/** Badan permintaan submit-listens (fungsi murni agar mudah diuji). */
export function buildListenPayload(type: 'playing_now' | 'single', meta: ScrobbleMeta, listenedAt?: number): unknown {
  const item: Record<string, unknown> = {
    track_metadata: {
      artist_name: meta.artist,
      track_name: meta.title,
      ...(meta.album ? { release_name: meta.album } : {}),
      additional_info: {
        media_player: 'YTM Desktop',
        submission_client: 'YTM Desktop',
        music_service: 'youtube.com',
        origin_url: `https://music.youtube.com/watch?v=${meta.id}`
      }
    }
  }
  if (type === 'single' && listenedAt) item.listened_at = listenedAt
  return { listen_type: type, payload: [item] }
}

async function call(path: string, token: string, init?: RequestInit): Promise<Response> {
  try {
    return await appFetch(`${API}${path}`, {
      ...init,
      headers: { Authorization: `Token ${token}`, 'Content-Type': 'application/json', 'User-Agent': UA },
      signal: AbortSignal.timeout(12_000)
    })
  } catch (e) {
    throw new AppException('OFFLINE', e instanceof Error ? e.message : String(e))
  }
}

export async function submit(token: string, type: 'playing_now' | 'single', meta: ScrobbleMeta, listenedAt?: number): Promise<void> {
  const res = await call('/submit-listens', token, { method: 'POST', body: JSON.stringify(buildListenPayload(type, meta, listenedAt)) })
  if (!res.ok) throw new AppException(res.status === 401 ? 'AUTH_REQUIRED' : 'UNKNOWN', `ListenBrainz HTTP ${res.status}`)
}

/** Memeriksa token; mengembalikan nama pengguna. */
export async function validate(token: string): Promise<string> {
  const res = await call('/validate-token', token)
  if (!res.ok) throw new AppException('UNKNOWN', `ListenBrainz HTTP ${res.status}`)
  const j = (await res.json()) as { valid?: boolean; user_name?: string }
  if (!j.valid) throw new AppException('AUTH_REQUIRED', 'Invalid token')
  return j.user_name ?? ''
}
