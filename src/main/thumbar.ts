import { nativeImage } from 'electron'
import type { PlayerSnapshot } from '../shared/types'
import { THUMB_ICONS } from './thumbIcons'
import { sendCommand } from './playerBridge'
import { getMainWindow } from './windows'

const icon = (key: keyof typeof THUMB_ICONS): Electron.NativeImage =>
  nativeImage.createFromDataURL(`data:image/png;base64,${THUMB_ICONS[key]}`)

let lastKey = ''

/** Tombol Prev / Play-Pause / Next pada pratinjau thumbnail taskbar Windows. */
export function updateThumbar(snap: PlayerSnapshot): void {
  const win = getMainWindow()
  if (!win || win.isDestroyed() || process.platform !== 'win32') return
  const playing = snap.status === 'playing' || snap.status === 'loading'
  const has = snap.track !== null
  const key = `${has}|${playing}`
  if (key === lastKey) return
  lastKey = key
  try {
    win.setThumbarButtons([
      { tooltip: 'Previous', icon: icon('prev'), flags: has ? [] : ['disabled'], click: () => sendCommand('prev') },
      {
        tooltip: playing ? 'Pause' : 'Play',
        icon: icon(playing ? 'pause' : 'play'),
        flags: has ? [] : ['disabled'],
        click: () => sendCommand('toggle')
      },
      { tooltip: 'Next', icon: icon('next'), flags: has ? [] : ['disabled'], click: () => sendCommand('next') }
    ])
  } catch (e) {
    console.warn('[thumbar]', e)
  }
}

/** Dipanggil saat jendela utama dibuat ulang (tombol thumbnail hilang bersama jendela lama). */
export function resetThumbar(): void {
  lastKey = ''
}
