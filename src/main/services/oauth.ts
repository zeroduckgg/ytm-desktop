import { app, safeStorage, shell } from 'electron'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OAuthCode } from '../../shared/types'
import { AppException } from './errors'

/**
 * Login Google tanpa cookie dan tanpa jendela login: alur "perangkat" (kode di google.com/device), seperti login
 * di TV. Pengguna memasukkan kode di browser mana pun; aplikasi hanya menerima token akses/refresh, tidak pernah
 * password atau cookie. Token disimpan terenkripsi (DPAPI via safeStorage) bila tersedia.
 */
const file = (): string => join(app.getPath('userData'), 'oauth.json')

export type Credentials = Record<string, unknown>

export function loadCredentials(): Credentials | null {
  try {
    const raw = (JSON.parse(readFileSync(file(), 'utf8')) as { v?: string }).v
    if (!raw) return null
    const text = raw.startsWith('enc:')
      ? safeStorage.decryptString(Buffer.from(raw.slice(4), 'base64'))
      : raw.startsWith('raw:')
        ? raw.slice(4)
        : null
    return text ? (JSON.parse(text) as Credentials) : null
  } catch {
    return null
  }
}

export function hasCredentials(): boolean {
  return existsSync(file()) && loadCredentials() !== null
}

export function saveCredentials(c: Credentials): void {
  const text = JSON.stringify(c)
  const v = safeStorage.isEncryptionAvailable() ? `enc:${safeStorage.encryptString(text).toString('base64')}` : `raw:${text}`
  writeFileSync(file(), JSON.stringify({ v }), { mode: 0o600 })
}

export function clearCredentials(): void {
  rmSync(file(), { force: true })
}

const DEFAULT_URL = 'https://www.google.com/device'
let cancelCurrent: (() => void) | null = null
let lastUrl = DEFAULT_URL

/** Buka lagi halaman kode perangkat (alamat dari server sudah divalidasi, bukan dari renderer). */
export function openDevicePage(): void {
  if (cancelCurrent) void shell.openExternal(lastUrl)
}

export function cancelOAuth(): void {
  cancelCurrent?.()
}

/** Satu-satunya cara membuka URL dari server: hanya https ke google.com, selain itu pakai alamat bawaan. */
export function safeVerificationUrl(u: unknown): string {
  try {
    const url = new URL(String(u))
    if (url.protocol === 'https:' && /(^|\.)google\.com$/.test(url.hostname)) return url.toString()
  } catch {
    /* pakai bawaan */
  }
  return DEFAULT_URL
}

export function isValidUserCode(c: unknown): c is string {
  return typeof c === 'string' && /^[A-Za-z0-9-]{4,24}$/.test(c)
}

/** Mulai alur kode perangkat. Selesai saat pengguna mengizinkan; error CANCELLED bila dibatalkan, EXPIRED bila habis waktu. */
export async function startOAuth(onCode: (c: OAuthCode) => void): Promise<void> {
  if (cancelCurrent) throw new AppException('INVALID_INPUT', 'BUSY')
  const { Innertube } = await import('youtubei.js')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const yt: any = await Innertube.create({ lang: 'en', location: 'US', retrieve_player: false })

  yt.session.on('auth-pending', (d: { verification_url?: string; user_code?: string }) => {
    if (!isValidUserCode(d.user_code)) return
    const url = safeVerificationUrl(d.verification_url)
    lastUrl = url
    onCode({ url, code: d.user_code })
    void shell.openExternal(url)
  })
  yt.session.on('auth', (e: { credentials: Credentials }) => saveCredentials(e.credentials))
  yt.session.on('update-credentials', (e: { credentials: Credentials }) => saveCredentials(e.credentials))

  let timer: NodeJS.Timeout | undefined
  const stop = new Promise<never>((_, reject) => {
    cancelCurrent = () => reject(new AppException('INVALID_INPUT', 'CANCELLED'))
    timer = setTimeout(() => reject(new AppException('INVALID_INPUT', 'EXPIRED')), 10 * 60_000)
  })
  try {
    await Promise.race([yt.session.signIn(), stop])
    if (!hasCredentials()) throw new AppException('UNKNOWN', 'No credentials received')
  } finally {
    clearTimeout(timer)
    cancelCurrent = null
  }
}
