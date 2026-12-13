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
  const res = await net.fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': `ytm-desktop/${app.getVersion()}` }
  })
  if (res.status === 404) return null // belum ada rilis
  if (!res.ok) throw new AppException('OFFLINE', `GitHub ${res.status}`)
  return (await res.json()) as Release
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

export async function installUpdate(report: (p: UpdateProgress) => void, beforeQuit: () => void): Promise<void> {
  if (!cached) await checkForUpdate()
  const { info, asset } = cached!
  if (!info.available) throw new AppException('INVALID_INPUT', 'Up to date')
  if (!asset || isPortable()) {
    if (info.releaseUrl) await shell.openExternal(info.releaseUrl)
    return
  }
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

    report({ state: 'launching', progress: 1 })
    beforeQuit()
    spawn(file, [], { detached: true, stdio: 'ignore' }).unref()
    app.quit()
  } catch (e) {
    rmSync(file, { force: true })
    throw e
  }
}
