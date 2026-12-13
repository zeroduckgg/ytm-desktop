import { app, safeStorage, shell } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { IntegrationsStatus, PlayerSnapshot } from '../../shared/types'
import { discord, buildActivity } from './discord'
import { AppException } from './errors'
import * as lb from './listenbrainz'
import * as lfm from './lastfm'
import { ScrobbleTracker } from './scrobbleCore'

/** Integrasi opsional: scrobble ListenBrainz & Discord Rich Presence. Token disimpan terenkripsi (DPAPI) bila tersedia. */
interface Stored {
  lb?: string // "enc:<base64>" | "raw:<token>"
  discordClientId?: string
  lastfmKey?: string // API key (bukan rahasia)
  lastfmSecret?: string // terenkripsi seperti token LB
  lastfmSession?: string // session key, terenkripsi
  lastfmUser?: string
  lastfmToken?: string // token sementara selama menunggu persetujuan di situs Last.fm
}

const seal = (v: string): string => (safeStorage.isEncryptionAvailable() ? `enc:${safeStorage.encryptString(v).toString('base64')}` : `raw:${v}`)
function unseal(v: string | undefined): string | null {
  if (!v) return null
  try {
    if (v.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'))
    if (v.startsWith('raw:')) return v.slice(4)
  } catch {
    /* rusak */
  }
  return null
}

const file = (): string => join(app.getPath('userData'), 'integrations.json')
let cache: Stored | null = null

function read(): Stored {
  if (cache) return cache
  try {
    cache = JSON.parse(readFileSync(file(), 'utf8')) as Stored
  } catch {
    cache = {}
  }
  return cache
}

function write(s: Stored): void {
  try {
    writeFileSync(file(), JSON.stringify(s), { mode: 0o600 })
  } catch (e) {
    throw new AppException('DISK_ERROR', e instanceof Error ? e.message : String(e))
  }
  cache = s
}

function lbToken(): string | null {
  const v = read().lb
  if (!v) return null
  try {
    if (v.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'))
    if (v.startsWith('raw:')) return v.slice(4)
  } catch {
    /* rusak / tidak bisa didekripsi */
  }
  return null
}

export function getStatus(): IntegrationsStatus {
  const s = read()
  return {
    listenbrainzConfigured: Boolean(lbToken()),
    discordClientId: s.discordClientId ?? '',
    lastfmApiKey: s.lastfmKey ?? '',
    lastfmUser: unseal(s.lastfmSession) ? (s.lastfmUser ?? '') : '',
    lastfmPending: Boolean(s.lastfmToken)
  }
}

export function setIntegrations(patch: unknown): IntegrationsStatus {
  if (typeof patch !== 'object' || patch === null) throw new AppException('INVALID_INPUT', 'Invalid input')
  const p = patch as { listenbrainzToken?: unknown; discordClientId?: unknown }
  const next: Stored = { ...read() }
  if (p.listenbrainzToken !== undefined) {
    if (typeof p.listenbrainzToken !== 'string') throw new AppException('INVALID_INPUT', 'token')
    const tok = p.listenbrainzToken.trim()
    if (tok === '') delete next.lb
    else if (!lb.isValidToken(tok)) throw new AppException('INVALID_INPUT', 'token')
    else next.lb = safeStorage.isEncryptionAvailable() ? `enc:${safeStorage.encryptString(tok).toString('base64')}` : `raw:${tok}`
  }
  if (p.discordClientId !== undefined) {
    if (typeof p.discordClientId !== 'string' || !/^(\d{15,25})?$/.test(p.discordClientId.trim())) throw new AppException('INVALID_INPUT', 'client id')
    next.discordClientId = p.discordClientId.trim()
  }
  write(next)
  applyDiscord()
  return getStatus()
}

/* ---------------------------- Last.fm ---------------------------- */

/** Simpan API key + shared secret (dari last.fm/api/account/create). Mengganti kunci memutus sesi lama. */
export function setLastfmKeys(apiKey: unknown, secret: unknown): IntegrationsStatus {
  if (typeof apiKey !== 'string' || typeof secret !== 'string' || !lfm.isValidKey(apiKey.trim()) || !lfm.isValidKey(secret.trim())) {
    throw new AppException('INVALID_INPUT', 'lastfm keys')
  }
  const next: Stored = { ...read(), lastfmKey: apiKey.trim(), lastfmSecret: seal(secret.trim()) }
  delete next.lastfmSession
  delete next.lastfmUser
  delete next.lastfmToken
  write(next)
  return getStatus()
}

/** Langkah 1: minta token dan buka halaman persetujuan Last.fm di browser. */
export async function lastfmStart(): Promise<IntegrationsStatus> {
  const s = read()
  const secret = unseal(s.lastfmSecret)
  if (!s.lastfmKey || !secret) throw new AppException('INVALID_INPUT', 'lastfm keys')
  const token = await lfm.getToken(s.lastfmKey, secret)
  write({ ...s, lastfmToken: token })
  await shell.openExternal(lfm.authUrl(s.lastfmKey, token)) // selalu https://www.last.fm/api/auth/
  return getStatus()
}

/** Langkah 2: setelah pengguna menyetujui, tukar token dengan session key. */
export async function lastfmFinish(): Promise<IntegrationsStatus> {
  const s = read()
  const secret = unseal(s.lastfmSecret)
  if (!s.lastfmKey || !secret || !s.lastfmToken) throw new AppException('INVALID_INPUT', 'lastfm pending')
  const ses = await lfm.getSession(s.lastfmKey, secret, s.lastfmToken)
  const next: Stored = { ...s, lastfmSession: seal(ses.key), lastfmUser: ses.name }
  delete next.lastfmToken
  write(next)
  return getStatus()
}

export function lastfmDisconnect(): IntegrationsStatus {
  const next: Stored = { ...read() }
  delete next.lastfmSession
  delete next.lastfmUser
  delete next.lastfmToken
  write(next)
  return getStatus()
}

export async function testListenBrainz(): Promise<string> {
  const tok = lbToken()
  if (!tok) throw new AppException('AUTH_REQUIRED', 'No token')
  return lb.validate(tok)
}

export function applyDiscord(): void {
  discord.configure(read().discordClientId ?? '')
}

const tracker = new ScrobbleTracker()
const lfmTracker = new ScrobbleTracker()

/** Dipanggil dari playerBridge untuk setiap snapshot pemutar. Kegagalan jaringan hanya dicatat (tidak mengganggu pemutaran). */
export function onSnapshot(snap: PlayerSnapshot, statusChanged: boolean): void {
  const token = lbToken()
  if (token) {
    const ev = tracker.update(snap, Date.now() / 1000)
    if (ev.playingNow) void lb.submit(token, 'playing_now', ev.playingNow).catch((e) => console.warn('[listenbrainz]', e instanceof Error ? e.message : e))
    if (ev.listen) void lb.submit(token, 'single', ev.listen.meta, ev.listen.listenedAt).catch((e) => console.warn('[listenbrainz]', e instanceof Error ? e.message : e))
  }
  const s = read()
  const sk = unseal(s.lastfmSession)
  const secret = unseal(s.lastfmSecret)
  if (sk && secret && s.lastfmKey) {
    const key = s.lastfmKey
    const ev = lfmTracker.update(snap, Date.now() / 1000)
    const warn = (e: unknown): void => console.warn('[lastfm]', e instanceof Error ? e.message : e)
    if (ev.playingNow) void lfm.nowPlaying(key, secret, sk, ev.playingNow).catch(warn)
    if (ev.listen) void lfm.scrobble(key, secret, sk, ev.listen.meta, ev.listen.listenedAt).catch(warn)
  }
  if (statusChanged) discord.setActivity(buildActivity(snap, Date.now()))
}
