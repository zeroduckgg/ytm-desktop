// Mengunduh yt-dlp.exe dan ffmpeg.exe ke resources/bin.
// Jalankan: npm run fetch-bin   (tambahkan --force untuk mengunduh ulang)
import { createWriteStream, existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, rename, rm } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const binDir = join(root, 'resources', 'bin')
const force = process.argv.includes('--force')

async function download(url, dest) {
  console.log(`> ${url}`)
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} saat mengunduh ${url}`)
  const tmp = `${dest}.part`
  await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp))
  await rename(tmp, dest)
  console.log(`  tersimpan: ${dest}`)
}

async function findFile(dir, name) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      const found = await findFile(p, name)
      if (found) return found
    } else if (e.name.toLowerCase() === name) return p
  }
  return null
}

// Build ffmpeg Windows (GPL, statis). Sumber utama: yt-dlp/FFmpeg-Builds; cadangan: BtbN.
const FFMPEG_URLS = [
  'https://github.com/yt-dlp/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip',
  'https://github.com/BtbN/FFmpeg-Builds/releases/latest/download/ffmpeg-master-latest-win64-gpl.zip'
]

async function fetchFfmpeg() {
  const target = join(binDir, 'ffmpeg.exe')
  if (existsSync(target) && !force) return console.log('ffmpeg.exe sudah ada (pakai --force untuk unduh ulang).')

  const work = join(binDir, '_ffmpeg_tmp')
  await rm(work, { recursive: true, force: true })
  await mkdir(work, { recursive: true })
  const zip = join(work, 'ffmpeg.zip')

  let ok = false
  let lastErr
  for (const url of FFMPEG_URLS) {
    try {
      await download(url, zip)
      ok = true
      break
    } catch (e) {
      lastErr = e
      console.warn(`  gagal: ${e.message}`)
    }
  }
  if (!ok) throw lastErr

  // tar.exe (bsdtar) bawaan Windows 10+ bisa mengekstrak .zip.
  const x = spawnSync('tar', ['-xf', zip, '-C', work], { stdio: 'inherit' })
  if (x.status !== 0) throw new Error('Gagal mengekstrak ffmpeg.zip (perintah "tar" tidak tersedia?). Ekstrak manual dan salin bin/ffmpeg.exe ke resources/bin.')

  const exe = await findFile(work, 'ffmpeg.exe')
  if (!exe) throw new Error('ffmpeg.exe tidak ditemukan di dalam arsip.')
  await copyFile(exe, target)
  await rm(work, { recursive: true, force: true })
  console.log(`  tersimpan: ${target}`)
}

await mkdir(binDir, { recursive: true })
await download('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe', join(binDir, 'yt-dlp.exe'))
await fetchFfmpeg()
console.log('\nSelesai. yt-dlp.exe dan ffmpeg.exe ada di resources/bin.')
