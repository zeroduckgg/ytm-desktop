import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { ytdlpPath } from './binaries'
import { ytdlpCookieArgs } from './auth'
import { AppException } from './errors'
import { ytdlpProxyArgs } from './netProxy'

export { ytdlpPath }

/** Meminta yt-dlp mencetak URL audio langsung (-g). Berjalan sebagai proses terpisah (tidak membebani main process). */
export async function resolveWithYtDlp(videoId: string): Promise<string> {
  const bin = ytdlpPath()
  if (!existsSync(bin)) {
    throw new AppException('YTDLP_MISSING', `yt-dlp tidak ditemukan di ${bin}. Jalankan "npm run fetch-bin".`)
  }

  const ck = await ytdlpCookieArgs()
  return new Promise<string>((resolve, reject) => {
    const args = [
      ...ytdlpProxyArgs(),
      ...ck.args,
      '-g',
      '-f',
      'bestaudio[ext=m4a]/bestaudio',
      '--no-playlist',
      '--no-warnings',
      `https://music.youtube.com/watch?v=${videoId}`
    ]
    const child = spawn(bin, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('yt-dlp timeout'))
    }, 30_000)

    child.stdout.on('data', (d: Buffer) => (stdout += d.toString()))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString()))
    child.on('error', (e) => {
      clearTimeout(timer)
      ck.cleanup()
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      ck.cleanup()
      const url = stdout.split(/\r?\n/).find((l) => l.startsWith('http'))
      if (code === 0 && url) resolve(url)
      else reject(new Error(stderr.trim() || `yt-dlp exit code ${code}`))
    })
  })
}
