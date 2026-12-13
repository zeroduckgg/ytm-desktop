import { app } from 'electron'
import { existsSync, mkdirSync } from 'node:fs'
import { copyFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

/** Folder binary yang dibundle (yt-dlp, ffmpeg). Saat dev: resources/bin; saat terpasang: <resources>/bin. */
export function binDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'bin') : join(app.getAppPath(), 'resources', 'bin')
}

/** Ikon aplikasi (tray, jendela, notifikasi). */
export function iconPath(): string {
  return app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build', 'icon.png')
}

const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name)

const bundledYtdlp = (): string => join(binDir(), exe('yt-dlp'))
/** Salinan yt-dlp yang bisa ditulis (untuk auto-update); folder instalasi / versi portable tidak boleh dimodifikasi. */
const userYtdlp = (): string => join(app.getPath('userData'), 'bin', exe('yt-dlp'))

/** Pakai salinan di userData bila ada (hasil update), kalau tidak, versi bundle. */
export const ytdlpPath = (): string => (existsSync(userYtdlp()) ? userYtdlp() : bundledYtdlp())
export const ffmpegPath = (): string => join(binDir(), exe('ffmpeg'))

/** Menyiapkan salinan yt-dlp yang dapat diperbarui. Salinan lama diganti jika versi bundle lebih baru (mis. setelah update aplikasi). */
export async function prepareUserYtdlp(): Promise<string | null> {
  const src = bundledYtdlp()
  if (!existsSync(src)) return existsSync(userYtdlp()) ? userYtdlp() : null
  const dest = userYtdlp()
  try {
    mkdirSync(join(app.getPath('userData'), 'bin'), { recursive: true })
    const needCopy = !existsSync(dest) || (await stat(src)).mtimeMs > (await stat(dest)).mtimeMs
    if (needCopy) await copyFile(src, dest)
    return dest
  } catch (e) {
    console.warn('[yt-dlp] gagal menyiapkan salinan yang bisa diperbarui:', e)
    return existsSync(dest) ? dest : src
  }
}
