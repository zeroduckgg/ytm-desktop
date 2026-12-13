import { net, session } from 'electron'
import { getAppSettings } from './appSettings'

/**
 * Proxy kustom (opsional). Kosong = pengaturan sistem (perilaku bawaan). Bila diisi:
 *  - sesi Electron memakai proxy itu;
 *  - semua permintaan main process lewat net.fetch (ikut proxy sesi), bukan fetch Node yang mengabaikan proxy;
 *  - yt-dlp dijalankan dengan --proxy.
 */
export const customProxy = (): string => getAppSettings().proxy

export async function applyProxy(): Promise<void> {
  const url = customProxy()
  try {
    await session.defaultSession.setProxy(url ? { mode: 'fixed_servers', proxyRules: url } : { mode: 'system' })
  } catch (e) {
    console.warn('[proxy] gagal menerapkan proxy:', e instanceof Error ? e.message : e)
  }
}

/** fetch yang menghormati proxy kustom; tanpa proxy kustom memakai fetch bawaan Node (perilaku lama tidak berubah). */
export const appFetch = ((input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) =>
  customProxy() ? net.fetch(input as string, init as never) : fetch(input, init)) as typeof fetch

export const ytdlpProxyArgs = (): string[] => {
  const u = customProxy()
  return u ? ['--proxy', u] : []
}
