import { createHash } from 'node:crypto'
import { AppException } from './errors'
import { appFetch } from './netProxy'
import type { ScrobbleMeta } from './scrobbleCore'

const API = 'https://ws.audioscrobbler.com/2.0/'

export const isValidKey = (k: string): boolean => /^[a-f0-9]{32}$/i.test(k)

/** Tanda tangan Last.fm: md5 dari parameter terurut (tanpa format/callback) + shared secret. */
export function sign(params: Record<string, string>, secret: string): string {
  const base = Object.keys(params)
    .filter((k) => k !== 'format' && k !== 'callback')
    .sort()
    .map((k) => k + params[k])
    .join('')
  return createHash('md5').update(base + secret, 'utf8').digest('hex')
}

async function call(params: Record<string, string>, secret: string, post: boolean): Promise<Record<string, unknown>> {
  const p = { ...params }
  p.api_sig = sign(p, secret)
  p.format = 'json'
  const body = new URLSearchParams(p)
  let res: Response
  try {
    res = post
      ? await appFetch(API, { method: 'POST', body, headers: { 'User-Agent': 'YTM-Desktop (personal client)' }, signal: AbortSignal.timeout(12_000) })
      : await appFetch(`${API}?${body.toString()}`, { headers: { 'User-Agent': 'YTM-Desktop (personal client)' }, signal: AbortSignal.timeout(12_000) })
  } catch (e) {
    throw new AppException('OFFLINE', e instanceof Error ? e.message : String(e))
  }
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (typeof j.error === 'number') throw new AppException(j.error === 4 || j.error === 9 || j.error === 14 ? 'AUTH_REQUIRED' : 'UNKNOWN', `Last.fm ${j.error}: ${String(j.message ?? '')}`)
  return j
}

export async function getToken(apiKey: string, secret: string): Promise<string> {
  const j = await call({ method: 'auth.getToken', api_key: apiKey }, secret, false)
  if (typeof j.token !== 'string') throw new AppException('UNKNOWN', 'Last.fm: no token')
  return j.token
}

export const authUrl = (apiKey: string, token: string): string =>
  `https://www.last.fm/api/auth/?api_key=${encodeURIComponent(apiKey)}&token=${encodeURIComponent(token)}`

export async function getSession(apiKey: string, secret: string, token: string): Promise<{ key: string; name: string }> {
  const j = await call({ method: 'auth.getSession', api_key: apiKey, token }, secret, false)
  const s = j.session as { key?: unknown; name?: unknown } | undefined
  if (typeof s?.key !== 'string' || typeof s?.name !== 'string') throw new AppException('UNKNOWN', 'Last.fm: no session')
  return { key: s.key, name: s.name }
}

export async function nowPlaying(apiKey: string, secret: string, sk: string, m: ScrobbleMeta): Promise<void> {
  await call({ method: 'track.updateNowPlaying', api_key: apiKey, sk, artist: m.artist, track: m.title, ...(m.album ? { album: m.album } : {}) }, secret, true)
}

export async function scrobble(apiKey: string, secret: string, sk: string, m: ScrobbleMeta, at: number): Promise<void> {
  await call({ method: 'track.scrobble', api_key: apiKey, sk, 'artist[0]': m.artist, 'track[0]': m.title, 'timestamp[0]': String(Math.floor(at)), ...(m.album ? { 'album[0]': m.album } : {}) }, secret, true)
}
