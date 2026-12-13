import { app } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { IPC } from '../../shared/ipc'
import type { DownloadJob, DownloadSettings, EnqueueResult, Track } from '../../shared/types'
import { ytdlpCookieArgs } from './auth'
import { ffmpegPath, ytdlpPath } from './binaries'
import * as db from './db'
import { AppException, toAppError } from './errors'
import { ytdlpProxyArgs } from './netProxy'
import { renderTemplate } from './naming'
import { getSettings, updateSettings } from './settings'
import { buildEncodeArgs, buildMetadataFile, fetchCover, flacPictureBlock } from './tags'

/* ------------------------------------------------------------------ */
/* Konstanta & helper                                                  */
/* ------------------------------------------------------------------ */

const MAX_ATTEMPTS = 3
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000]
/** Hanya error yang bisa sembuh sendiri yang di-retry otomatis. */
const RETRYABLE = new Set<string>(['OFFLINE', 'RATE_LIMITED', 'UNKNOWN'])
const RUNNING = new Set<DownloadJob['status']>(['downloading', 'converting'])
const DOWNLOAD_SHARE = 0.85 // porsi progress untuk tahap unduh; sisanya konversi
const EMIT_INTERVAL_MS = 250

/** Dilempar saat proses dihentikan sengaja (pause/cancel); bukan error sungguhan. */
class Stopped extends Error {
  constructor() {
    super('stopped')
    this.name = 'Stopped'
  }
}

/** Kegagalan konversi ffmpeg: deterministik, jadi tidak di-retry otomatis. */
class ConvertFailure extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConvertFailure'
  }
}

/**
 * Menghentikan proses beserta anak-anaknya. Penting di Windows: yt-dlp.exe (PyInstaller) menjalankan proses anak,
 * sehingga child.kill() saja akan meninggalkan unduhan yang terus berjalan di latar belakang.
 */
function killTree(child: ChildProcess | undefined): void {
  if (!child || child.pid === undefined || child.exitCode !== null) return
  if (process.platform === 'win32') {
    try {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } catch {
      child.kill()
    }
  } else {
    child.kill('SIGTERM')
  }
}

/** Mencari file audio hasil unduh yang sudah lengkap (bukan .part/.ytdl). */
async function findAudio(dir: string): Promise<string | undefined> {
  try {
    const name = (await readdir(dir)).find((f) => f.startsWith('audio.') && !/\.(part|ytdl|temp|tmp)$/i.test(f))
    return name ? join(dir, name) : undefined
  } catch {
    return undefined
  }
}

/** Memindahkan file; jika beda drive (EXDEV) salin lalu hapus. */
async function moveFile(src: string, dest: string): Promise<void> {
  try {
    await rename(src, dest)
  } catch {
    await copyFile(src, dest)
    await unlink(src)
  }
}

interface Runtime {
  job: DownloadJob
  child?: ChildProcess
  /** Diset saat pause/cancel diminta; dibaca oleh proses yang sedang berjalan. */
  stop?: 'pause' | 'cancel'
  retryTimer?: NodeJS.Timeout
  lastEmit: number
  /** Tahun dari yt-dlp (cadangan bila Track tidak punya). */
  year?: string
}

type Sender = (channel: string, payload: unknown) => void

/* ------------------------------------------------------------------ */
/* Download manager                                                    */
/* ------------------------------------------------------------------ */

class DownloadManager {
  private items = new Map<string, Runtime>()
  private send: Sender = () => undefined
  /** Path tujuan yang sedang dipakai job lain (mencegah dua job menimpa file yang sama). */
  private reserved = new Set<string>()
  private dbWarned = false

  /** Dipanggil sekali setelah app siap. Memulihkan antrean dari database (yang terputus -> paused). */
  init(sender: Sender): void {
    this.send = sender
    try {
      for (const job of db.loadDownloads()) {
        if (job.status === 'queued' || RUNNING.has(job.status)) {
          job.status = 'paused'
          job.speed = undefined
          job.etaSec = undefined
        }
        this.items.set(job.id, { job, lastEmit: 0 })
      }
    } catch (e) {
      this.warnDb(e)
    }
  }

  /** Menghentikan semua proses saat aplikasi keluar dan menyimpan statusnya sebagai paused. */
  shutdown(): void {
    for (const r of this.items.values()) {
      if (r.retryTimer) clearTimeout(r.retryTimer)
      if (RUNNING.has(r.job.status) || r.job.status === 'queued') {
        r.stop = 'pause'
        killTree(r.child)
        r.job.status = 'paused'
        r.job.speed = undefined
        r.job.etaSec = undefined
        this.persist(r.job)
      }
    }
  }

  /* ----------------------------- Query ----------------------------- */

  list(): DownloadJob[] {
    return [...this.items.values()].map((r) => this.view(r.job)).sort((a, b) => a.createdAt - b.createdAt)
  }

  /** Path file untuk job selesai yang file-nya masih ada (dipakai proxy pemutaran lokal). */
  filePathOf(jobId: string): string | undefined {
    const job = this.items.get(jobId)?.job
    return job?.status === 'done' && job.filePath && existsSync(job.filePath) ? job.filePath : undefined
  }

  /** Id job selesai untuk lagu ini (jika file-nya masih ada) -> lagu diputar dari disk, bukan dari internet. */
  localJobFor(trackId: string): string | undefined {
    for (const { job } of this.items.values()) {
      if (job.track.id === trackId && this.filePathOf(job.id)) return job.id
    }
    return undefined
  }

  getSettings(): DownloadSettings {
    return getSettings()
  }

  setSettings(patch: unknown): DownloadSettings {
    const next = updateSettings(patch)
    this.pump() // concurrency mungkin naik
    return next
  }

  /* ----------------------------- Perintah ----------------------------- */

  enqueue(tracks: Track[]): EnqueueResult {
    const s = getSettings()
    const result: EnqueueResult = { added: 0, duplicates: 0, alreadyQueued: 0 }
    const seen = new Set<string>()

    for (const track of tracks) {
      if (seen.has(track.id)) continue
      seen.add(track.id)

      const existing = [...this.items.values()].find((r) => r.job.track.id === track.id)
      if (existing) {
        const { job } = existing
        if (job.status === 'done') {
          if (job.filePath && existsSync(job.filePath)) {
            result.duplicates++
            continue
          }
          this.drop(existing) // file sudah dihapus pengguna -> catatan lama dibuang, unduh ulang
        } else if (job.status === 'error') {
          this.retry(job.id)
          result.added++
          continue
        } else {
          result.alreadyQueued++
          continue
        }
      }

      const job: DownloadJob = {
        id: randomUUID(),
        track,
        format: s.format,
        quality: s.quality,
        status: 'queued',
        progress: 0,
        attempt: 0,
        createdAt: Date.now()
      }
      const r: Runtime = { job, lastEmit: 0 }
      this.items.set(job.id, r)
      this.persist(job)
      this.emit(r, true)
      result.added++
    }

    this.pump()
    return result
  }

  pause(id: string): void {
    const r = this.items.get(id)
    if (!r) return
    const { status } = r.job
    if (status === 'queued') {
      if (r.retryTimer) clearTimeout(r.retryTimer)
      r.retryTimer = undefined
      this.setPaused(r)
    } else if (RUNNING.has(status)) {
      r.stop = 'pause'
      killTree(r.child) // run() akan menangkap Stopped lalu menandai paused
    }
  }

  resume(id: string): void {
    const r = this.items.get(id)
    if (!r || r.job.status !== 'paused') return
    r.job.status = 'queued'
    r.job.attempt = 0
    r.job.error = undefined
    this.persist(r.job)
    this.emit(r, true)
    this.pump()
  }

  retry(id: string): void {
    const r = this.items.get(id)
    if (!r || r.job.status !== 'error') return
    r.job.status = 'queued'
    r.job.attempt = 0
    r.job.error = undefined
    r.job.finishedAt = undefined
    this.persist(r.job)
    this.emit(r, true)
    this.pump()
  }

  /** Membatalkan unduhan (hentikan proses, hapus file sementara, hapus dari daftar). */
  cancel(id: string): void {
    const r = this.items.get(id)
    if (!r) return
    if (RUNNING.has(r.job.status)) {
      r.stop = 'cancel'
      killTree(r.child) // run() membersihkan setelah proses benar-benar berhenti
    } else {
      this.dropAndClean(r)
    }
  }

  /** Menghapus catatan dari daftar. File hasil unduhan TIDAK dihapus. */
  remove(id: string): void {
    const r = this.items.get(id)
    if (!r) return
    if (r.job.status === 'done') this.drop(r)
    else this.cancel(id)
  }

  pauseAll(): void {
    for (const r of [...this.items.values()]) {
      if (r.job.status === 'queued' || RUNNING.has(r.job.status)) this.pause(r.job.id)
    }
  }

  resumeAll(): void {
    for (const r of [...this.items.values()]) if (r.job.status === 'paused') this.resume(r.job.id)
  }

  clearFinished(): void {
    for (const r of [...this.items.values()]) if (r.job.status === 'done') this.drop(r)
  }

  /* ----------------------------- Internal ----------------------------- */

  private view(job: DownloadJob): DownloadJob {
    return job.status === 'done' && job.filePath ? { ...job, fileMissing: !existsSync(job.filePath) } : { ...job }
  }

  private emit(r: Runtime, force = false): void {
    const now = Date.now()
    if (!force && now - r.lastEmit < EMIT_INTERVAL_MS) return
    r.lastEmit = now
    this.send(IPC.DL_UPDATE, this.view(r.job))
  }

  private persist(job: DownloadJob): void {
    try {
      db.saveDownload(job)
    } catch (e) {
      this.warnDb(e) // database opsional: unduhan tetap jalan, hanya tidak tersimpan antar sesi
    }
  }

  private warnDb(e: unknown): void {
    if (this.dbWarned) return
    this.dbWarned = true
    console.warn('[download] database tidak tersedia, antrean tidak disimpan:', e instanceof Error ? e.message : e)
  }

  private tmpDirOf(id: string): string {
    return join(app.getPath('userData'), 'dl-tmp', id)
  }

  private setPaused(r: Runtime): void {
    r.job.status = 'paused'
    r.job.speed = undefined
    r.job.etaSec = undefined
    this.persist(r.job)
    this.emit(r, true)
  }

  /** Menghapus job dari memori + database + UI. */
  private drop(r: Runtime): void {
    if (r.retryTimer) clearTimeout(r.retryTimer)
    this.items.delete(r.job.id)
    try {
      db.deleteDownload(r.job.id)
    } catch (e) {
      this.warnDb(e)
    }
    this.send(IPC.DL_REMOVED, r.job.id)
  }

  private dropAndClean(r: Runtime): void {
    this.drop(r)
    void rm(this.tmpDirOf(r.job.id), { recursive: true, force: true })
  }

  /** Menjalankan job antrean selama jumlah yang berjalan < batas paralel. */
  private pump(): void {
    const limit = getSettings().concurrency
    const all = [...this.items.values()]
    let running = all.filter((r) => RUNNING.has(r.job.status)).length
    if (running >= limit) return

    const waiting = all
      .filter((r) => r.job.status === 'queued' && !r.retryTimer)
      .sort((a, b) => a.job.createdAt - b.job.createdAt)

    for (const r of waiting) {
      if (running >= limit) break
      running++
      void this.run(r) // run() mengubah status ke 'downloading' secara sinkron sebelum await pertama
    }
  }

  private async run(r: Runtime): Promise<void> {
    const { job } = r
    r.stop = undefined
    job.status = 'downloading'
    job.attempt += 1
    job.error = undefined
    job.speed = undefined
    job.etaSec = undefined
    this.persist(job)
    this.emit(r, true)

    const tmpDir = this.tmpDirOf(job.id)
    try {
      await mkdir(tmpDir, { recursive: true })

      // Jika sebelumnya sudah lengkap diunduh (mis. di-pause saat konversi), lewati tahap unduh.
      let input = await findAudio(tmpDir)
      if (!input) {
        await this.fetchAudio(r, tmpDir)
        input = await findAudio(tmpDir)
        if (!input) throw new AppException('UNAVAILABLE', 'Audio file was not produced')
      }
      if (r.stop) throw new Stopped()

      job.status = 'converting'
      job.progress = Math.max(job.progress, DOWNLOAD_SHARE)
      job.speed = undefined
      job.etaSec = undefined
      this.emit(r, true)

      const finalPath = await this.convert(r, input, tmpDir)
      const info = await stat(finalPath)

      r.stop = undefined
      job.status = 'done'
      job.progress = 1
      job.filePath = finalPath
      job.sizeBytes = info.size
      job.finishedAt = Date.now()
      job.error = undefined
      this.persist(job)
      this.emit(r, true)
      void rm(tmpDir, { recursive: true, force: true })
    } catch (e) {
      this.handleFailure(r, e)
    } finally {
      r.child = undefined
      this.pump()
    }
  }

  private handleFailure(r: Runtime, e: unknown): void {
    const { job } = r

    if (r.stop === 'cancel') {
      this.dropAndClean(r)
      return
    }
    if (r.stop === 'pause') {
      this.setPaused(r) // file sementara dipertahankan agar bisa dilanjutkan
      return
    }

    const err = toAppError(e)
    job.error = err
    job.speed = undefined
    job.etaSec = undefined

    const retryable = !(e instanceof ConvertFailure) && RETRYABLE.has(err.code) && job.attempt < MAX_ATTEMPTS
    if (retryable) {
      job.status = 'queued'
      r.retryTimer = setTimeout(() => {
        r.retryTimer = undefined
        this.pump()
      }, RETRY_DELAYS_MS[job.attempt - 1] ?? 10_000)
    } else {
      job.status = 'error'
      job.finishedAt = Date.now()
    }
    this.persist(job)
    this.emit(r, true)
  }

  /* ------------------------------ yt-dlp ------------------------------ */

  private async fetchAudio(r: Runtime, tmpDir: string): Promise<void> {
    const bin = ytdlpPath()
    if (!existsSync(bin)) {
      throw new AppException('YTDLP_MISSING', `yt-dlp tidak ditemukan di ${bin}. Jalankan "npm run fetch-bin".`)
    }
    const { job } = r
    const num = (v: string | undefined): number => {
      const x = Number(v)
      return Number.isFinite(x) ? x : 0 // "NA" -> NaN -> 0
    }

    const ck = await ytdlpCookieArgs()
    const args = [
      ...ytdlpProxyArgs(),
      ...ck.args,
      '--no-playlist',
      '--no-warnings',
      '--no-colors',
      '--continue', // lanjutkan file .part setelah pause/retry
      '-f',
      'bestaudio/best',
      '--retries',
      '5',
      '--socket-timeout',
      '30',
      '--http-chunk-size',
      '10M', // mengurangi throttling server YouTube
      '--newline',
      '--progress',
      '--progress-template',
      'download:PROG|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
      '--print',
      'before_dl:META|%(release_year)s|%(upload_date)s',
      '--no-simulate',
      '-o',
      join(tmpDir, 'audio.%(ext)s'),
      `https://music.youtube.com/watch?v=${job.track.id}`
    ]

    return new Promise<void>((resolve, reject) => {
      if (r.stop) {
        ck.cleanup()
        return reject(new Stopped())
      }
      const child = spawn(bin, args, { windowsHide: true })
      r.child = child

      const onLine = (line: string): void => {
        if (line.startsWith('PROG|')) {
          const [, downloaded, total, estimate, speed, eta] = line.split('|')
          const size = num(total) || num(estimate)
          if (size > 0) job.progress = Math.min(DOWNLOAD_SHARE, (num(downloaded) / size) * DOWNLOAD_SHARE)
          job.speed = num(speed) || undefined
          job.etaSec = num(eta) || undefined
          this.emit(r)
        } else if (line.startsWith('META|')) {
          const [, releaseYear, uploadDate] = line.split('|')
          if (/^\d{4}$/.test(releaseYear ?? '')) r.year = releaseYear
          else if (/^\d{8}$/.test(uploadDate ?? '')) r.year = uploadDate.slice(0, 4)
        }
      }

      let buffer = ''
      let stderr = ''
      child.stdout.on('data', (d: Buffer) => {
        buffer += d.toString()
        const parts = buffer.split(/\r\n|\n|\r/)
        buffer = parts.pop() ?? ''
        parts.forEach(onLine)
      })
      child.stderr.on('data', (d: Buffer) => {
        stderr = (stderr + d.toString()).slice(-4000)
      })
      child.on('error', (e) => {
        ck.cleanup()
        reject(e)
      })
      child.on('close', (code) => {
        ck.cleanup()
        if (buffer) onLine(buffer)
        if (r.stop) reject(new Stopped())
        else if (code === 0) resolve()
        else reject(new Error(stderr.trim() || `yt-dlp exit code ${code}`))
      })
    })
  }

  /* ------------------------------ ffmpeg ------------------------------ */

  private runFfmpeg(r: Runtime, args: string[]): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (r.stop) return reject(new Stopped())
      const child = spawn(ffmpegPath(), args, { windowsHide: true })
      r.child = child
      let stderr = ''
      child.stderr.on('data', (d: Buffer) => {
        stderr = (stderr + d.toString()).slice(-4000)
      })
      child.on('error', (e) => reject(new ConvertFailure(`ffmpeg: ${e.message}`)))
      child.on('close', (code) => {
        r.child = undefined
        if (r.stop) reject(new Stopped())
        else if (code === 0) resolve()
        else reject(new ConvertFailure(`ffmpeg: ${stderr.trim() || `exit code ${code}`}`))
      })
    })
  }

  /** Mengunduh cover dan mengubahnya ke JPEG. Gagal -> tanpa cover (tidak membatalkan unduhan). */
  private async prepareCover(r: Runtime, track: Track, tmpDir: string): Promise<string | undefined> {
    if (!track.thumbnail) return undefined
    const src = join(tmpDir, 'cover.src')
    const jpg = join(tmpDir, 'cover.jpg')
    try {
      await fetchCover(track.thumbnail, src)
      await this.runFfmpeg(r, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', src, '-frames:v', '1', '-q:v', '2', jpg])
      return jpg
    } catch (e) {
      if (e instanceof Stopped) throw e
      console.warn('[download] cover dilewati:', e instanceof Error ? e.message : e)
      return undefined
    }
  }

  private reservePath(base: string): string {
    let candidate = base
    let n = 2
    while (existsSync(candidate) || this.reserved.has(candidate.toLowerCase())) {
      candidate = base.replace(/(\.[^.\\/]+)$/, ` (${n})$1`)
      n++
    }
    this.reserved.add(candidate.toLowerCase())
    return candidate
  }

  /** Konversi + tag + cover, lalu pindahkan ke folder tujuan. Mengembalikan path akhir. */
  private async convert(r: Runtime, input: string, tmpDir: string): Promise<string> {
    const ff = ffmpegPath()
    if (!existsSync(ff)) {
      throw new AppException('FFMPEG_MISSING', `ffmpeg tidak ditemukan di ${ff}. Jalankan "npm run fetch-bin".`)
    }

    const { job } = r
    const { track } = job
    const settings = getSettings()
    const year = track.year ?? r.year
    const out = join(tmpDir, `out.${job.format}`)
    const metaFile = join(tmpDir, 'meta.txt')
    await rm(out, { force: true })

    const coverFile = await this.prepareCover(r, track, tmpDir)
    const artists = track.artists.map((a) => a.name).filter(Boolean)
    const baseTags: Record<string, string | undefined> = {
      title: track.title || undefined,
      artist: artists.join(', ') || undefined,
      album: track.album?.name,
      album_artist: artists[0],
      date: year
    }

    const encode = async (withCover: boolean): Promise<void> => {
      const tags = { ...baseTags }
      if (withCover && coverFile && job.format === 'opus') {
        // Ogg Opus: cover disimpan sebagai tag METADATA_BLOCK_PICTURE (lewat file, bukan argumen: bisa ratusan KB)
        tags.METADATA_BLOCK_PICTURE = flacPictureBlock(await readFile(coverFile)).toString('base64')
      }
      await writeFile(metaFile, buildMetadataFile(tags), 'utf8')
      await this.runFfmpeg(
        r,
        buildEncodeArgs({
          input,
          output: out,
          format: job.format,
          quality: job.quality,
          metadataFile: metaFile,
          coverFile: withCover ? coverFile : undefined
        })
      )
    }

    try {
      await encode(Boolean(coverFile))
    } catch (e) {
      if (e instanceof Stopped || !coverFile) throw e
      console.warn('[download] konversi dengan cover gagal, mencoba tanpa cover:', e instanceof Error ? e.message : e)
      await rm(out, { force: true })
      await encode(false)
    }

    const segments = renderTemplate(settings.template, track, year)
    const base = join(settings.directory, ...segments.slice(0, -1), `${segments[segments.length - 1]}.${job.format}`)
    const finalPath = this.reservePath(base)
    try {
      // Pertahanan berlapis: path akhir wajib tetap berada di dalam folder tujuan.
      if (relative(settings.directory, finalPath).startsWith('..')) {
        throw new AppException('INVALID_INPUT', 'Resolved path escapes download directory')
      }
      await mkdir(dirname(finalPath), { recursive: true })
      await moveFile(out, finalPath)
      return finalPath
    } finally {
      this.reserved.delete(finalPath.toLowerCase())
    }
  }
}

export const downloads = new DownloadManager()
