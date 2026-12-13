import { app, globalShortcut } from 'electron'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { IPC } from '../shared/ipc'
import { registerIpc } from './ipc'
import { getAppSettings } from './services/appSettings'
import { createMainWindow, getMainWindow, markQuitting, showMain } from './windows'
import { sweepAuthTemp } from './services/auth'
import { discord } from './services/discord'
import { applyDiscord } from './services/integrations'
import { closeDb } from './services/db'
import { downloads } from './services/downloader'
import { startStreamProxy, stopStreamProxy } from './services/streamProxy'
import { prepareUserYtdlp } from './services/binaries'
import { updateYtDlp } from './services/ytdlpUpdate'
import { checkForUpdate, launchStagedInstaller, stageUpdate } from './services/appUpdate'
import { registerMediaKeys } from './services/shortcuts'
import { applyProxy } from './services/netProxy'

/** Catat error tak tertangani ke userData/crash.log dan jangan biarkan satu error mematikan aplikasi. */
function installCrashLog(): void {
  const log = (kind: string, e: unknown): void => {
    const text = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e)
    console.error(`[${kind}]`, text)
    try {
      appendFileSync(join(app.getPath('userData'), 'crash.log'), `${new Date().toISOString()} ${kind}: ${text}\n\n`)
    } catch {
      /* abaikan */
    }
  }
  process.on('uncaughtException', (e) => log('uncaughtException', e))
  process.on('unhandledRejection', (e) => log('unhandledRejection', e))
  app.on('render-process-gone', (_e, wc, d) => {
    log('render-process-gone', `${d.reason} (exit ${d.exitCode}) ${wc.getURL()}`)
    // Jendela utama mati (bukan jendela login): muat ulang agar aplikasi tidak hilang.
    if (wc === getMainWindow()?.webContents && d.reason !== 'clean-exit') wc.reload()
  })
  app.on('child-process-gone', (_e, d) => log('child-process-gone', `${d.type}: ${d.reason} (exit ${d.exitCode})`))
}
installCrashLog()

/** Log siklus hidup (jendela dibuat/ditutup, quit) ke userData/lifecycle.log untuk melacak penutupan tak terduga. */
function installLifecycleLog(): void {
  const file = (): string => join(app.getPath('userData'), 'lifecycle.log')
  const log = (msg: string): void => {
    console.log(`[life] ${msg}`)
    try {
      appendFileSync(file(), `${new Date().toISOString()} ${msg}\n`)
    } catch {
      /* abaikan */
    }
  }
  app.on('browser-window-created', (_e, w) => {
    log(`window dibuat #${w.id} "${w.getTitle()}"`)
    w.on('close', () => log(`window close #${w.id}`))
    w.on('closed', () => log(`window closed #${w.id}`))
    w.webContents.on('render-process-gone', (_ev, d) => log(`renderer gone #${w.id}: ${d.reason} exit=${d.exitCode}`))
    w.webContents.on('unresponsive', () => log(`unresponsive #${w.id}`))
  })
  app.on('window-all-closed', () => log('window-all-closed'))
  app.on('before-quit', () => log('before-quit'))
  app.on('will-quit', () => log('will-quit'))
  app.on('quit', (_e, code) => log(`quit code=${code}`))
  void app.whenReady().then(() => log(`start; userData=${app.getPath('userData')}`))
  setInterval(() => {
    const m = process.memoryUsage()
    if (m.heapUsed > 150 * 1024 * 1024) log(`heap main ${Math.round(m.heapUsed / 1048576)} MB`)
  }, 5000).unref()
}
installLifecycleLog()

/**
 * Penghematan RAM — harus diterapkan SEBELUM app 'ready'.
 *  - batas heap V8 (renderer & main) mencegah pertumbuhan tak terbatas;
 *  - cache disk dibatasi;
 *  - mode hemat RAM (default): tanpa akselerasi GPU (proses GPU Chromium ~100 MB) + mode "low-end device".
 */
function applyMemorySwitches(): void {
  // Hanya batas atas (bukan alokasi). 256 MB terlalu kecil: parsing feed youtubei.js setelah login membuat V8 kehabisan heap dan proses mati tanpa log.
  app.commandLine.appendSwitch('js-flags', '--max-old-space-size=1024')
  app.commandLine.appendSwitch('disk-cache-size', String(30 * 1024 * 1024))
  app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,Translate,MediaRouter')
  if (getAppSettings().lowMemory) {
    app.disableHardwareAcceleration()
    app.commandLine.appendSwitch('enable-low-end-device-mode')
    // Catatan: 'in-process-gpu' dan 'disable-site-isolation-trials' sengaja TIDAK dipakai — keduanya membuat proses utama
    // crash saat jendela login Google berpindah situs. Hemat RAM tetap didapat dari GPU nonaktif + low-end mode.
    app.commandLine.appendSwitch('disable-background-networking')
    app.commandLine.appendSwitch('disable-component-update')
    app.commandLine.appendSwitch('no-pings')
  }
}
applyMemorySwitches()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showMain())

  void app.whenReady().then(async () => {
    sweepAuthTemp()
    registerIpc(() => getMainWindow())
    downloads.init((channel, payload) => getMainWindow()?.webContents.send(channel, payload))
    await startStreamProxy()
    createMainWindow()
    registerMediaKeys((command) => getMainWindow()?.webContents.send(IPC.MEDIA_KEY, command))
    void applyProxy()
    applyDiscord()

    // Auto-update yt-dlp di latar belakang (tidak menghalangi startup; kegagalan hanya dicatat).
    void prepareUserYtdlp().then(() => updateYtDlp()).catch((e) => console.warn('[yt-dlp] update gagal:', e))

    // Cek versi baru aplikasi 15 detik setelah start; gagal/offline = diam saja.
    setTimeout(() => {
      void checkForUpdate()
        .then((info) => {
          if (!info.available) return
          if (getAppSettings().autoUpdate && info.canInstall) {
            // Unduh diam-diam; dipasang saat keluar. Gagal -> pemberitahuan biasa (pasang manual dari Pengaturan).
            void stageUpdate()
              .then((v) => {
                if (v) getMainWindow()?.webContents.send(IPC.UPDATE_READY, v)
                else getMainWindow()?.webContents.send(IPC.UPDATE_FOUND, info)
              })
              .catch((e) => {
                console.warn('[update] unduh otomatis gagal:', e instanceof Error ? e.message : e)
                getMainWindow()?.webContents.send(IPC.UPDATE_FOUND, info)
              })
          } else getMainWindow()?.webContents.send(IPC.UPDATE_FOUND, info)
        })
        .catch((e) => console.warn('[update] cek gagal:', e instanceof Error ? e.message : e))
    }, 15_000)

    app.on('activate', () => showMain())
  })

  // Tanpa tray: menutup jendela = keluar dari aplikasi.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', () => {
    markQuitting()
    downloads.shutdown()
  })

  app.on('will-quit', () => {
    globalShortcut.unregisterAll()
    discord.stop()
    stopStreamProxy()
    sweepAuthTemp()
    launchStagedInstaller()
    closeDb()
  })
}
