import type { PlayerSnapshot, Track } from '../../shared/types'
import { AppException } from '../services/errors'

const bad = (what: string): never => {
  throw new AppException('INVALID_INPUT', `Invalid ${what}`)
}

export const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const BROWSE_ID = /^[A-Za-z0-9_-]{2,64}$/

export function browseId(v: unknown): string {
  return typeof v === 'string' && BROWSE_ID.test(v) ? v : bad('id')
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export function jobId(v: unknown): string {
  return typeof v === 'string' && UUID.test(v) ? v : bad('job id')
}

export function positiveInt(v: unknown): number {
  return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : bad('id')
}

export function playlistName(v: unknown): string {
  return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 80 ? v.trim() : bad('name')
}

const shortText = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' && v.length <= max ? v : undefined

function optionalId(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 && v.length <= 64 ? v : undefined
}

/**
 * Data lagu dari renderer tidak dipercaya: diperiksa dan dibangun ulang field demi field
 * sebelum disimpan ke SQLite.
 */
export function sanitizeTrack(raw: unknown): Track {
  if (typeof raw !== 'object' || raw === null) return bad('track')
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !VIDEO_ID.test(r.id)) return bad('track id')

  const artists = Array.isArray(r.artists)
    ? r.artists.slice(0, 10).flatMap((a) => {
        const o = a as Record<string, unknown> | null
        const name = shortText(o?.name, 200)
        return name ? [{ id: optionalId(o?.id), name }] : []
      })
    : []

  const albumObj = r.album as Record<string, unknown> | undefined
  const albumName = shortText(albumObj?.name, 200)
  const thumb = shortText(r.thumbnail, 600)

  return {
    kind: 'track',
    id: r.id,
    title: shortText(r.title, 300) ?? '',
    artists,
    album: albumName ? { id: optionalId(albumObj?.id), name: albumName } : undefined,
    durationSec: typeof r.durationSec === 'number' && r.durationSec >= 0 && r.durationSec < 86400 ? r.durationSec : undefined,
    thumbnail: thumb && /^https:\/\//.test(thumb) ? thumb : undefined,
    year: typeof r.year === 'string' && /^\d{4}$/.test(r.year) ? r.year : undefined
  }
}

export function sanitizeTracks(raw: unknown, max = 500): Track[] {
  if (!Array.isArray(raw) || raw.length > max) return bad('tracks')
  return raw.map(sanitizeTrack)
}

const STATUSES = new Set(['idle', 'loading', 'playing', 'paused', 'error'])

export function sanitizeSnapshot(raw: unknown): PlayerSnapshot {
  if (typeof raw !== 'object' || raw === null) return bad('snapshot')
  const r = raw as Record<string, unknown>
  if (typeof r.status !== 'string' || !STATUSES.has(r.status)) return bad('status')
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 86400 ? v : 0)
  let track: PlayerSnapshot['track'] = null
  if (typeof r.track === 'object' && r.track !== null) {
    const t = r.track as Record<string, unknown>
    if (typeof t.id !== 'string' || !VIDEO_ID.test(t.id)) return bad('track')
    track = {
      id: t.id,
      title: shortText(t.title, 300) ?? '',
      artist: shortText(t.artist, 300) ?? '',
      thumbnail: typeof t.thumbnail === 'string' && /^https:\/\//.test(t.thumbnail) && t.thumbnail.length < 1000 ? t.thumbnail : undefined
    }
  }
  return {
    track,
    status: r.status as PlayerSnapshot['status'],
    position: num(r.position),
    duration: num(r.duration),
    fav: r.fav === true,
    muted: r.muted === true
  }
}
