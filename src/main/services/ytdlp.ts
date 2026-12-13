import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { ytdlpPath } from './binaries'
import { ytdlpCookieArgs } from './auth'
import { AppException } from './errors'
import { ytdlpProxyArgs } from './netProxy'

export { ytdlpPath }

interface Attempt {
  cookies: boolean
  extra: string[]
}

/**
 * Urutan percobaan. YouTube kadang menolak kombinasi tertentu ("Requested format is not available"), mis. cookie dari
 * sesi login aplikasi, atau klien web tanpa runtime JS. Percobaan berikutnya mengganti cookie / klien / runtime.
 */
const ATTEMPTS: Attempt[] = [
  { cookies: true, extra: [] },
  { cookies: false, extra: [] },
  { cookies: false, extra: ['--extractor-args', 'youtube:player_client=android_vr,tv'] },
  { cookies: false, extra: ['--js-runtimes', 'node'] }
]
let startAt = 0 // percobaan yang terakhir berhasil: mulai dari sana agar tidak mengulang yang gagal terus

function runOnce(bin: string, videoId: string, attempt: Attempt): Promise<string> {
  return ytdlpCookieArgs().then(
    (ck) =>
      new Promise<string>((resolve, reject) => {
        if (!attempt.cookies) ck.cleanup()
        const args = [
          ...ytdlpProxyArgs(),
          ...(attempt.cookies ? ck.args : []),
          ...attempt.extra,
          '-g',
          '-f',
          'bestaudio[ext=m4a]/bestaudio/best',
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
  )
}

/** Meminta yt-dlp mencetak URL audio langsung (-g). Berjalan sebagai proses terpisah (tidak membebani main process). */
export async function resolveWithYtDlp(videoId: string): Promise<string> {
  const bin = ytdlpPath()
  if (!existsSync(bin)) {
    throw new AppException('YTDLP_MISSING', `yt-dlp tidak ditemukan di ${bin}. Jalankan "npm run fetch-bin".`)
  }
  const hasCookies = (await ytdlpCookieArgs().then((c) => (c.cleanup(), c.args.length > 0))) as boolean
  const list = ATTEMPTS.map((a, i) => ({ a, i })).filter(({ a }) => hasCookies || !a.cookies)
  const order = [...list.filter(({ i }) => i >= startAt), ...list.filter(({ i }) => i < startAt)]
  let firstError: Error | null = null
  for (const { a, i } of order) {
    try {
      const url = await runOnce(bin, videoId, a)
      if (i !== startAt) console.warn(`[yt-dlp] berhasil dengan percobaan #${i + 1}`)
      startAt = i
      return url
    } catch (e) {
      firstError ??= e instanceof Error ? e : new Error(String(e))
      if (/timeout|ENOENT/i.test(String(e))) break // bukan masalah format: percobaan lain tidak akan membantu
    }
  }
  throw firstError ?? new Error('yt-dlp gagal')
}
