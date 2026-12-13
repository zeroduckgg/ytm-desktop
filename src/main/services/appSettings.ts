import { app } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppSettings } from '../../shared/types'
import { AppException } from './errors'

export const DEFAULT_SHORTCUTS = { toggle: 'MediaPlayPause', next: 'MediaNextTrack', prev: 'MediaPreviousTrack' }
const DEFAULTS: AppSettings = {
  notifications: true,
  lowMemory: true,
  hideExplicit: false,
  sponsorBlock: false,
  startPage: 'home',
  autoUpdate: true,
  proxy: '',
  shortcuts: DEFAULT_SHORTCUTS
}

/** Proxy yang diterima: skema + host:port saja (tanpa path/kredensial di URL). */
export const isValidProxy = (v: string): boolean => /^(https?|socks4|socks5):\/\/[A-Za-z0-9.-]{1,253}:\d{1,5}$/.test(v)

/** Accelerator Electron sederhana: tombol media atau modifier + 1 tombol. Tidak menerima karakter aneh. */
export const isValidAccelerator = (v: string): boolean =>
  /^(Media(PlayPause|NextTrack|PreviousTrack|Stop)|((CommandOrControl|Control|Alt|Shift|Super)\+){1,3}([A-Z0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Left|Right|Up|Down|Plus|Home|End|PageUp|PageDown))$/.test(v)

let cache: AppSettings | null = null
const file = (): string => join(app.getPath('userData'), 'app-settings.json')

export function getAppSettings(): AppSettings {
  if (cache) return cache
  let saved: Partial<AppSettings> = {}
  try {
    saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<AppSettings>
  } catch {
    /* belum ada / rusak -> default */
  }
  cache = {
    notifications: typeof saved.notifications === 'boolean' ? saved.notifications : DEFAULTS.notifications,
    lowMemory: typeof saved.lowMemory === 'boolean' ? saved.lowMemory : DEFAULTS.lowMemory,
    hideExplicit: typeof saved.hideExplicit === 'boolean' ? saved.hideExplicit : DEFAULTS.hideExplicit,
    sponsorBlock: typeof saved.sponsorBlock === 'boolean' ? saved.sponsorBlock : DEFAULTS.sponsorBlock,
    startPage: saved.startPage === 'explore' || saved.startPage === 'library' ? saved.startPage : 'home',
    autoUpdate: typeof saved.autoUpdate === 'boolean' ? saved.autoUpdate : DEFAULTS.autoUpdate,
    proxy: typeof saved.proxy === 'string' && isValidProxy(saved.proxy) ? saved.proxy : '',
    shortcuts: {
      toggle: saved.shortcuts && isValidAccelerator(String(saved.shortcuts.toggle)) ? saved.shortcuts.toggle : DEFAULTS.shortcuts.toggle,
      next: saved.shortcuts && isValidAccelerator(String(saved.shortcuts.next)) ? saved.shortcuts.next : DEFAULTS.shortcuts.next,
      prev: saved.shortcuts && isValidAccelerator(String(saved.shortcuts.prev)) ? saved.shortcuts.prev : DEFAULTS.shortcuts.prev
    }
  }
  return cache
}

export function updateAppSettings(patch: unknown): AppSettings {
  if (typeof patch !== 'object' || patch === null) throw new AppException('INVALID_INPUT', 'Invalid settings')
  const p = patch as Record<string, unknown>
  const next = { ...getAppSettings() }
  if ('notifications' in p) {
    if (typeof p.notifications !== 'boolean') throw new AppException('INVALID_INPUT', 'notifications')
    next.notifications = p.notifications
  }
  if ('lowMemory' in p) {
    if (typeof p.lowMemory !== 'boolean') throw new AppException('INVALID_INPUT', 'lowMemory')
    next.lowMemory = p.lowMemory
  }
  for (const k of ['hideExplicit', 'sponsorBlock', 'autoUpdate'] as const) {
    if (k in p) {
      if (typeof p[k] !== 'boolean') throw new AppException('INVALID_INPUT', k)
      next[k] = p[k] as boolean
    }
  }
  if ('startPage' in p) {
    if (p.startPage !== 'home' && p.startPage !== 'explore' && p.startPage !== 'library') throw new AppException('INVALID_INPUT', 'startPage')
    next.startPage = p.startPage
  }
  if ('proxy' in p) {
    if (typeof p.proxy !== 'string' || (p.proxy.trim() !== '' && !isValidProxy(p.proxy.trim()))) throw new AppException('INVALID_INPUT', 'proxy')
    next.proxy = p.proxy.trim()
  }
  if ('shortcuts' in p) {
    const sc = p.shortcuts as Record<string, unknown> | null
    if (!sc || typeof sc !== 'object') throw new AppException('INVALID_INPUT', 'shortcuts')
    const out = { ...next.shortcuts }
    for (const k of ['toggle', 'next', 'prev'] as const) {
      if (k in sc) {
        if (typeof sc[k] !== 'string' || !isValidAccelerator(sc[k] as string)) throw new AppException('INVALID_INPUT', `shortcut ${k}`)
        out[k] = sc[k] as string
      }
    }
    next.shortcuts = out
  }
  try {
    writeFileSync(file(), JSON.stringify(next, null, 2))
  } catch (e) {
    throw new AppException('DISK_ERROR', e instanceof Error ? e.message : String(e))
  }
  cache = next
  return next
}
