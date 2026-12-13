import { globalShortcut } from 'electron'
import type { MediaCommand } from '../../shared/types'
import { getAppSettings } from './appSettings'

let send: ((c: MediaCommand) => void) | null = null

/** (Re)daftarkan pintasan global sesuai pengaturan. Aman dipanggil berulang kali. */
export function registerMediaKeys(sender?: (c: MediaCommand) => void): void {
  if (sender) send = sender
  if (!send) return
  const emit = send
  globalShortcut.unregisterAll()
  const sc = getAppSettings().shortcuts
  const bindings: Array<[string, MediaCommand]> = [
    [sc.toggle, 'toggle'],
    [sc.next, 'next'],
    [sc.prev, 'prev'],
    ['MediaStop', 'stop']
  ]
  const used = new Set<string>()
  for (const [accelerator, command] of bindings) {
    if (used.has(accelerator)) continue // dua aksi tidak boleh berbagi satu tombol
    used.add(accelerator)
    let ok = false
    try {
      ok = globalShortcut.register(accelerator, () => emit(command))
    } catch {
      ok = false
    }
    if (!ok) console.warn(`[media-keys] gagal mendaftarkan ${accelerator} (mungkin dipakai aplikasi lain)`)
  }
}
