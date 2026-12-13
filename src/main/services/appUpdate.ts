import { app, net, shell } from 'electron'
import { createHash, randomUUID } from 'node:crypto'
import { createWriteStream, mkdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import type { UpdateInfo, UpdateProgress } from '../../shared/types'
import { AppException } from './errors'

/**
 * Pembaruan aplikasi lewat GitHub Releases (tanpa server sendiri):
 *  - cek: GET api.github.com/repos/<repo>/releases/latest, bandingkan dengan versi yang berjalan;
 *  - pasang: unduh file *Setup*.exe dari rilis itu, cocokkan SHA-256 bila GitHub menyediakannya, lalu jalankan.
 * Repo tetap (publik). Build portable hanya diarahkan ke halaman rilis.
 */
export const UPDATE_REPO = 'zeroduckgg/ytm-desktop'
const isPortable = (): boolean => Boolean(process.env['PORTABLE_EXECUTABLE_FILE'])

interface Asset {
  name: string
  browser_download_url: string
  size: number
  digest?: string
}
interface Release {
  tag_name: string
  html_url: string
  body?: string
  assets?: Asset[]
}

/** "v1.2.3-beta" -> [1,2,3]. Bagian non-angka diabaikan. */
export function parseVersion(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((p) => Number.parseInt(p, 10) || 0)
}

export function isNewer(latest: string, current: string): boolean {
  const a = parseVersion(latest)
  const b = parseVersion(current)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    if (x !== y) return x > y
  }
  return false
}

let cached: { info: UpdateInfo; asset?: Asset } | null = null

async function fetchLatest(): Promise<Release | null> {
  let res: Response
  try {
    res = await net.fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': `ytm-desktop/${app.getVersion()}` },
      signal: AbortSignal.timeout(15_000)
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    console.warn('[update] tidak bisa menghubungi GitHub:', msg)
    throw new AppException('OFFLINE', msg) // pesan asli (mis. ERR_NAME_NOT_RESOLVED, ERR_PROXY_CONNECTION_FAILED) ikut ditampilkan
  }
  if (res.status === 404) return null // belum ada rilis (atau repo privat)
  // API GitHub tanpa login dibatasi 60 permintaan/jam per IP (mudah habis di jaringan bersama/VPN): pakai jalur web biasa.
  if (res.status === 403 || res.status === 429) return fetchLatestViaWeb()
  if (!res.ok) {
    console.warn('[update] GitHub membalas', res.status)
    throw new AppException('UNKNOWN', `GitHub ${res.status}`)
  }
  return (await res.json()) as Release
}

/** Cadangan tanpa API: halaman /releases/latest (redirect ke tag) + daftar aset rilis. Tanpa catatan rilis, ukuran, dan hash. */
async function fetchLatestViaWeb(): Promise<Release | null> {
  const headers = { 'User-Agent': `ytm-desktop/${app.getVersion()}` }
  let res: Response
  try {
    res = await net.fetch(`https://github.com/${UPDATE_REPO}/releases/latest`, { headers, signal: AbortSignal.timeout(15_000) })
  } catch (e) {
    throw new AppException('OFFLINE', e instanceof Error ? e.message : String(e))
  }
  if (res.status === 404) return null
  if (!res.ok) throw new AppException('UNKNOWN', `GitHub ${res.status}`)
  const m = new RegExp(`^https://github\\.com/${UPDATE_REPO}/releases/tag/([^/?#]+)`).exec(res.url)
  if (!m) return null // diarahkan ke /releases: belum ada rilis
  const tag = decodeURIComponent(m[1])
  if (!/^[\w.+-]{1,64}$/.test(tag)) throw new AppException('INVALID_INPUT', 'Bad tag')

  const assets: Asset[] = []
  try {
    const list = await net.fetch(`https://github.com/${UPDATE_REPO}/releases/expanded_assets/${encodeURIComponent(tag)}`, {
      headers,
      signal: AbortSignal.timeout(15_000)
    })
    if (list.ok) {
      const html = await list.text()
      const seen = new Set<string>()
      for (const x of html.matchAll(/href="(\/[^"?#]+\/releases\/download\/[^"?#]+)"/g)) {
        if (!x[1].startsWith(`/${UPDATE_REPO}/releases/download/`) || seen.has(x[1])) continue
        seen.add(x[1])
        assets.push({ name: decodeURIComponent(x[1].split('/').pop() ?? ''), browser_download_url: `https://github.com${x[1]}`, size: 0 })
      }
    }
  } catch {
    /* tanpa daftar aset: pengguna diarahkan ke halaman rilis */
  }
  return { tag_name: tag, html_url: `https://github.com/${UPDATE_REPO}/releases/tag/${encodeURIComponent(tag)}`, assets }
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const current = app.getVersion()
  const rel = await fetchLatest()
  if (!rel) {
    const none: UpdateInfo = { current, latest: null, available: false, canInstall: false }
    cached = { info: none }
    return none
  }
  const latest = rel.tag_name.replace(/^v/i, '')
  const asset = (rel.assets ?? []).find((a) => /setup.*\.exe$/i.test(a.name) && !/portable/i.test(a.name))
  const info: UpdateInfo = {
    current,
    latest,
    available: isNewer(latest, current),
    notes: rel.body?.slice(0, 1500),
    canInstall: Boolean(asset) && !isPortable(),
    releaseUrl: /^https:\/\/github\.com\//.test(rel.html_url) ? rel.html_url : undefined
  }
  cached = { info, asset }
  return info
}

/** Unduh + verifikasi installer ke folder temp; mengembalikan path file. Melempar bila asal/ukuran/hash tidak cocok. */
async function downloadAsset(asset: Asset, report: (p: UpdateProgress) => void): Promise<string> {
  let url: URL
  try {
    url = new URL(asset.browser_download_url)
  } catch {
    throw new AppException('INVALID_INPUT', 'Bad asset url')
  }
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' || !url.pathname.startsWith(`/${UPDATE_REPO}/`)) {
    throw new AppException('INVALID_INPUT', 'Bad asset host')
  }

  const dir = join(app.getPath('temp'), 'ytm-desktop-update')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, `${randomUUID()}.exe`)
  try {
    const res = await net.fetch(url.toString())
    if (!res.ok || !res.body) throw new AppException('OFFLINE', `HTTP ${res.status}`)
    const total = Number(res.headers.get('content-length')) || asset.size || 0
    const hash = createHash('sha256')
    const out = createWriteStream(file)
    let got = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      got += value.length
      hash.update(value)
      if (!out.write(value)) await new Promise<void>((r) => out.once('drain', r))
      report({ state: 'downloading', progress: total > 0 ? Math.min(1, got / total) : 0 })
    }
    await new Promise<void>((resolve, reject) => out.end((e?: Error | null) => (e ? reject(e) : resolve())))

    if (asset.size && statSync(file).size !== asset.size) throw new AppException('DISK_ERROR', 'Size mismatch')
    const expected = asset.digest?.startsWith('sha256:') ? asset.digest.slice(7).toLowerCase() : null
    if (expected && hash.digest('hex') !== expected) throw new AppException('DISK_ERROR', 'Checksum mismatch')
    return file
  } catch (e) {
    rmSync(file, { force: true })
    throw e
  }
}

let staged: { file: string; version: string } | null = null

/**
 * Pembaruan otomatis: unduh installer di latar belakang (terverifikasi) dan simpan; dipasang saat aplikasi ditutup.
 * Mengembalikan versi yang siap dipasang, atau null bila tidak ada pembaruan / tidak bisa dipasang otomatis (portable, tanpa aset).
 */
export async function stageUpdate(): Promise<string | null> {
  if (staged) return staged.version
  const info = cached?.info ?? (await checkForUpdate())
  const asset = cached?.asset
  if (!info.available || !info.latest || !asset || isPortable()) return null
  const file = await downloadAsset(asset, () => undefined)
  staged = { file, version: info.latest }
  return info.latest
}

/** Dipanggil saat aplikasi benar-benar keluar: jalankan installer yang sudah diunduh (senyap, lalu buka kembali aplikasi). */
export function launchStagedInstaller(): void {
  if (!staged) return
  const { file } = staged
  staged = null
  try {
    spawn(file, ['/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
  } catch (e) {
    console.warn('[update] gagal menjalankan installer:', e instanceof Error ? e.message : e)
  }
}

export async function installUpdate(report: (p: UpdateProgress) => void, beforeQuit: () => void): Promise<void> {
  if (!cached) await checkForUpdate()
  const { info, asset } = cached!
  if (!info.available) throw new AppException('INVALID_INPUT', 'Up to date')
  if (!asset || isPortable()) {
    if (info.releaseUrl) await shell.openExternal(info.releaseUrl)
    return
  }
  // Pasang manual dari tombol: kalau sudah diunduh otomatis, pakai file itu (dengan jendela installer terlihat).
  const file = staged ? staged.file : await downloadAsset(asset, report)
  staged = null
  report({ state: 'launching', progress: 1 })
  beforeQuit()
  spawn(file, [], { detached: true, stdio: 'ignore' }).unref()
  app.quit()
}
