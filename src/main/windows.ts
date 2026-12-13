import { BrowserWindow, app, shell } from 'electron'
import { join } from 'node:path'
import { iconPath } from './services/binaries'
import { getSnapshot } from './playerBridge'
import { resetThumbar, updateThumbar } from './thumbar'

let mainWindow: BrowserWindow | null = null
let miniWindow: BrowserWindow | null = null
let quitting = false
let playing = false
let trimTimer: NodeJS.Timeout | null = null

/** Saat jendela utama tersembunyi dan tidak ada musik, izinkan Chromium men-throttle & kosongkan cache. */
function tuneBackground(): void {
  const win = mainWindow
  if (!win || win.isDestroyed()) return
  const visible = win.isVisible() && !win.isMinimized()
  const wc = win.webContents as Electron.WebContents & { setBackgroundThrottling?: (allowed: boolean) => void }
  wc.setBackgroundThrottling?.(!(visible || playing))

  if (trimTimer) clearTimeout(trimTimer)
  trimTimer = null
  if (!visible && !playing) {
    trimTimer = setTimeout(() => {
      void win.webContents.session.clearCache().catch(() => undefined)
      void win.webContents.session.clearCodeCaches({}).catch(() => undefined)
    }, 60_000)
  }
}

export function setPlaying(value: boolean): void {
  if (playing === value) return
  playing = value
  tuneBackground()
}

/** Samakan warna overlay tombol jendela (minimize/maximize/close) dengan warna dasar tema. */
export function setOverlayColor(rgb: string): void {
  const m = /^(\d{1,3}) (\d{1,3}) (\d{1,3})$/.exec(rgb)
  if (!m || !mainWindow || mainWindow.isDestroyed()) return
  const hex = '#' + [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')
  try {
    mainWindow.setTitleBarOverlay({ color: hex, symbolColor: '#ffffff', height: 56 })
  } catch {
    /* bukan Windows / tidak didukung */
  }
}

export const getMainWindow = (): BrowserWindow | null => mainWindow
export const getMiniWindow = (): BrowserWindow | null => miniWindow
export const isQuitting = (): boolean => quitting
export const markQuitting = (): void => {
  quitting = true
}

function webPrefs(): Electron.WebPreferences {
  return {
    preload: join(__dirname, '../preload/index.js'),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    // Audio berada di renderer utama; throttling diatur dinamis (lihat tuneBackground): mati saat memutar musik.
    backgroundThrottling: false,
    spellcheck: false,
    // Web Audio (equalizer) tidak boleh tertahan kebijakan autoplay.
    autoplayPolicy: 'no-user-gesture-required'
  }
}

function load(win: BrowserWindow, hash?: string): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(hash ? `${devUrl}#${hash}` : devUrl)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), hash ? { hash } : undefined)
}

function lockNavigation(win: BrowserWindow): void {
  // Jangan pernah membuka window baru / navigasi keluar di dalam app; link http(s) dibuka di browser sistem.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    if (url.split('#')[0] !== win.webContents.getURL().split('#')[0]) event.preventDefault()
  })
}

export function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 660,
    show: false,
    title: 'YTM Desktop',
    icon: iconPath(),
    backgroundColor: '#0b0b0e',
    autoHideMenuBar: true,
    // Tanpa title bar: header aplikasi yang jadi area seret; tombol minimize/maximize/close tetap dari Windows (overlay).
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0b0b0e', symbolColor: '#ffffff', height: 56 },
    webPreferences: webPrefs()
  })
  win.removeMenu()
  mainWindow = win
  win.once('ready-to-show', () => {
    win.show()
    resetThumbar()
    updateThumbar(getSnapshot())
  })
  // Shortcut aplikasi: zoom (Ctrl +/-/0), mini player (Ctrl+M), layar penuh (F11).
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const wc = win.webContents
    if (input.key === 'F11') {
      win.setFullScreen(!win.isFullScreen())
      event.preventDefault()
      return
    }
    if (!input.control || input.alt) return
    const k = input.key
    if (k === '=' || k === '+') wc.setZoomFactor(Math.min(1.6, Math.round((wc.getZoomFactor() + 0.1) * 10) / 10))
    else if (k === '-' || k === '_') wc.setZoomFactor(Math.max(0.6, Math.round((wc.getZoomFactor() - 0.1) * 10) / 10))
    else if (k === '0') wc.setZoomFactor(1)
    else if (k.toLowerCase() === 'm') toggleMini()
    else return
    event.preventDefault()
  })
  win.on('hide', tuneBackground)
  win.on('show', tuneBackground)
  win.on('minimize', tuneBackground)
  win.on('restore', tuneBackground)
  win.on('closed', () => {
    mainWindow = null
    if (trimTimer) clearTimeout(trimTimer)
  })
  lockNavigation(win)
  load(win)
  return win
}

export function showMain(): void {
  closeMini()
  const win = mainWindow
  if (!win) {
    createMainWindow()
    return
  }
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

export function openMini(): void {
  if (miniWindow) {
    miniWindow.show()
    return
  }
  const win = new BrowserWindow({
    width: 440,
    height: 124,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    frame: false,
    alwaysOnTop: true,
    show: false,
    title: 'YTM Mini',
    icon: iconPath(),
    backgroundColor: '#000000',
    webPreferences: webPrefs()
  })
  miniWindow = win
  win.once('ready-to-show', () => win.show())
  win.on('closed', () => {
    miniWindow = null
  })
  lockNavigation(win)
  load(win, 'mini')
  mainWindow?.hide()
}

export function closeMini(): void {
  miniWindow?.close()
  miniWindow = null
}

export function toggleMini(): void {
  if (miniWindow) showMain()
  else openMini()
}
