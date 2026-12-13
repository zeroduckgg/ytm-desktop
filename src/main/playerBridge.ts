import { BrowserWindow, Notification } from 'electron'
import { IPC } from '../shared/ipc'
import type { MediaCommand, PlayerSnapshot } from '../shared/types'
import { getAppSettings } from './services/appSettings'
import { iconPath } from './services/binaries'
import { onSnapshot } from './services/integrations'
import { updateThumbar } from './thumbar'
import { getMainWindow, getMiniWindow, setPlaying } from './windows'

let last: PlayerSnapshot = { track: null, status: 'idle', position: 0, duration: 0 }
let lastNotifiedId: string | null = null

export const getSnapshot = (): PlayerSnapshot => last

/** Dipanggil saat renderer utama mengirim status pemutar. Meneruskan ke mini player, thumbnail taskbar, dan notifikasi. */
export function onPlayerState(snap: PlayerSnapshot): void {
  const prevId = last.track?.id ?? null
  const prevStatus = last.status
  last = snap
  setPlaying(snap.status === 'playing' || snap.status === 'loading')

  getMiniWindow()?.webContents.send(IPC.MINI_STATE, snap)
  const changed = prevStatus !== snap.status || prevId !== (snap.track?.id ?? null)
  onSnapshot(snap, changed)
  if (prevStatus !== snap.status || prevId !== (snap.track?.id ?? null)) {
    updateThumbar(snap)
  }

  // Notifikasi saat lagu berganti & mulai diputar, hanya jika jendela utama tidak sedang dilihat pengguna.
  if (snap.track && snap.status === 'playing' && snap.track.id !== lastNotifiedId) {
    lastNotifiedId = snap.track.id
    const main = getMainWindow()
    const visibleAndFocused = Boolean(main && main.isVisible() && main.isFocused())
    if (getAppSettings().notifications && !visibleAndFocused && Notification.isSupported()) {
      new Notification({ title: snap.track.title, body: snap.track.artist, silent: true, icon: iconPath() }).show()
    }
  }
}

/** Kirim perintah media ke renderer utama (yang memegang elemen <audio>). */
export function sendCommand(command: MediaCommand): void {
  getMainWindow()?.webContents.send(IPC.MEDIA_KEY, command)
}

export function sendToMini(win: BrowserWindow | null): void {
  win?.webContents.send(IPC.MINI_STATE, last)
}
