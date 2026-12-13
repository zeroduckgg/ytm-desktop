import { BrowserWindow, app, dialog, session, type Cookie } from 'electron'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AuthStatus } from '../../shared/types'
import { ytdlpPath } from './binaries'
import { AppException } from './errors'
import { clearCredentials, hasCredentials } from './oauth'

/**
 * Login OPSIONAL. Pengguna masuk lewat jendela login (akun Google asli, tanpa password lewat aplikasi ini).
 * Cookie disimpan oleh Chromium di partition khusus (terenkripsi oleh OS di Windows) — aplikasi ini tidak
 * menyimpan email/password. Cookie dipakai untuk: Home/Explore yang dipersonalisasi (youtubei.js) dan
 * konten dibatasi usia (yt-dlp). Logout menghapus semua data partition tersebut.
 */
const PARTITION = 'persist:ytm-login'
const COOKIE_DOMAIN = /(^|\.)(youtube|google)\.com$/

const authDir = (): string => join(app.getPath('userData'), 'auth')

async function readCookies(): Promise<Cookie[]> {
  const all = await session.fromPartition(PARTITION).cookies.get({})
  return all.filter((c) => COOKIE_DOMAIN.test((c.domain ?? '').replace(/^\./, '')))
}

const isAuthed = (cs: Cookie[]): boolean => cs.some((c) => c.name === 'SAPISID' || c.name === '__Secure-3PAPISID')

/** Format Netscape (cookies.txt) yang dibaca yt-dlp. */
function toNetscape(cs: Cookie[]): string {
  const lines = ['# Netscape HTTP Cookie File']
  for (const c of cs) {
    const domain = c.domain ?? ''
    lines.push(
      [
        (c.httpOnly ? '#HttpOnly_' : '') + domain,
        domain.startsWith('.') ? 'TRUE' : 'FALSE',
        c.path ?? '/',
        c.secure ? 'TRUE' : 'FALSE',
        String(c.expirationDate ? Math.floor(c.expirationDate) : 0),
        c.name,
        c.value
      ].join('\t')
    )
  }
  return lines.join('\n') + '\n'
}

async function hasCookieLogin(): Promise<boolean> {
  try {
    return isAuthed(await readCookies())
  } catch {
    return false
  }
}

export async function authStatus(): Promise<AuthStatus> {
  if (hasCredentials()) return { loggedIn: true, method: 'oauth' }
  return (await hasCookieLogin()) ? { loggedIn: true, method: 'cookies' } : { loggedIn: false }
}

/** Header Cookie untuk youtubei.js, atau null jika belum login. */
export async function cookieHeader(): Promise<string | null> {
  try {
    const cs = await readCookies()
    if (!isAuthed(cs)) return null
    return cs.map((c) => `${c.name}=${c.value}`).join('; ')
  } catch {
    return null
  }
}

export interface CookieArgs {
  args: string[]
  cleanup: () => void
}

/**
 * Argumen `--cookies` untuk yt-dlp. Setiap proses mendapat salinan sendiri (yt-dlp menulis ulang file ini di akhir,
 * sehingga proses paralel tidak boleh berbagi satu file). Salinan dihapus lewat cleanup().
 */
export async function ytdlpCookieArgs(): Promise<CookieArgs> {
  const none: CookieArgs = { args: [], cleanup: () => {} }
  try {
    const cs = await readCookies()
    if (!isAuthed(cs)) return none
    mkdirSync(authDir(), { recursive: true })
    const file = join(authDir(), `cookies-${randomUUID()}.txt`)
    writeFileSync(file, toNetscape(cs), { mode: 0o600 })
    return { args: ['--cookies', file], cleanup: () => rmSync(file, { force: true }) }
  } catch {
    return none
  }
}

/** Hapus sisa file cookie sementara (saat start / keluar). */
export function sweepAuthTemp(): void {
  try {
    rmSync(authDir(), { recursive: true, force: true })
  } catch {
    /* abaikan */
  }
}

// Google menolak jendela login yang mengaku Chromium/Electron. Login memakai identitas Firefox (UA tanpa header
// client-hints sec-ch-ua), cara yang umum dipakai app Electron lain. Tidak ada jaminan: Google bisa mengubah aturannya.
const LOGIN_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
const LOGIN_URL = `https://accounts.google.com/ServiceLogin?service=youtube&continue=${encodeURIComponent('https://music.youtube.com/')}`
const LOGIN_HOSTS = /(^|\.)(google|youtube|gstatic|googleusercontent|googleapis|ggpht)\.com$/
let loginSessionReady = false

function prepareLoginSession(): void {
  if (loginSessionReady) return
  loginSessionReady = true
  const ses = session.fromPartition(PARTITION)
  ses.setUserAgent(LOGIN_UA, 'en-US,en;q=0.9')
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders
    h['User-Agent'] = LOGIN_UA
    for (const k of Object.keys(h)) if (k.toLowerCase().startsWith('sec-ch-ua')) delete h[k]
    cb({ requestHeaders: h })
  })
}

/** Login langsung: jendela Google di dalam aplikasi. Selesai (dan tertutup sendiri) saat cookie YouTube terdeteksi. */
export function loginEmbedded(_parent: BrowserWindow | null): Promise<AuthStatus> {
  return new Promise((resolve) => {
    prepareLoginSession()
    const win = new BrowserWindow({
      width: 500,
      height: 720,
      title: 'Google',
      autoHideMenuBar: true,
      backgroundColor: '#202124',
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false }
    })
    win.removeMenu()
    const wc = win.webContents
    wc.setUserAgent(LOGIN_UA)
    let finished = false
    const finish = (): void => {
      if (finished) return
      finished = true
      if (!win.isDestroyed()) win.hide()
      setTimeout(() => {
        if (!win.isDestroyed()) win.close()
      }, 500)
      void authStatus().then(resolve)
    }
    const check = async (): Promise<void> => {
      try {
        if (isAuthed(await readCookies())) {
          await new Promise((r) => setTimeout(r, 1000)) // beri waktu cookie lain selesai ditulis
          clearCredentials() // cookie jadi satu-satunya sumber login
          finish()
        }
      } catch {
        /* coba lagi pada navigasi berikutnya */
      }
    }
    const onNav = (_e: unknown, url: string): void => {
      try {
        const host = new URL(url).hostname
        if (host === 'music.youtube.com' || host === 'www.youtube.com') void check()
      } catch {
        /* abaikan */
      }
    }
    wc.on('did-navigate', onNav)
    wc.on('did-navigate-in-page', onNav)
    wc.on('will-navigate', (e, url) => {
      try {
        const u = new URL(url)
        if (u.protocol !== 'https:' || !LOGIN_HOSTS.test(u.hostname)) e.preventDefault()
      } catch {
        e.preventDefault()
      }
    })
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.on('closed', () => {
      if (finished) return
      finished = true
      void authStatus().then(resolve)
    })
    void win.loadURL(LOGIN_URL).catch(() => finish())
  })
}

/** Terapkan isi cookies.txt (format Netscape) ke sesi aplikasi. Hanya domain youtube.com / google.com yang diterima. */
async function applyNetscapeCookies(text: string): Promise<void> {
  const ses = session.fromPartition(PARTITION)
  for (const raw of text.split(/\r?\n/).slice(0, 5000)) {
    let line = raw.trim()
    if (!line) continue
    let httpOnly = false
    if (line.startsWith('#HttpOnly_')) {
      httpOnly = true
      line = line.slice('#HttpOnly_'.length)
    } else if (line.startsWith('#')) continue
    const f = line.split('\t')
    if (f.length < 7) continue
    const [domain, , path, secure, expires, name, ...rest] = f
    const host = domain.replace(/^\./, '')
    if (!COOKIE_DOMAIN.test(host) || !name) continue
    const exp = Number(expires)
    try {
      await ses.cookies.set({
        url: `https://${host}${path || '/'}`,
        name,
        value: rest.join('\t'),
        domain,
        path: path || '/',
        secure: secure === 'TRUE',
        httpOnly,
        ...(exp > 0 ? { expirationDate: exp } : {})
      })
    } catch {
      /* lewati cookie yang ditolak */
    }
  }
}

/**
 * Google menolak login dari app tertanam dan dari browser yang dibuka dengan port debug, jadi aplikasi tidak
 * membuka halaman login sendiri. Cara masuk: impor cookie dari file cookies.txt yang diekspor pengguna dari browser-nya.
 */
export async function importCookies(parent: BrowserWindow | null): Promise<AuthStatus> {
  const opts: Electron.OpenDialogOptions = {
    title: 'cookies.txt',
    properties: ['openFile'],
    filters: [{ name: 'cookies.txt', extensions: ['txt'] }]
  }
  const pick = parent ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
  if (pick.canceled || !pick.filePaths[0]) return authStatus()
  const file = pick.filePaths[0]
  if (statSync(file).size > 2 * 1024 * 1024) throw new AppException('INVALID_INPUT', 'File too large')
  await applyNetscapeCookies(readFileSync(file, 'utf8'))
  if (await hasCookieLogin()) clearCredentials()
  return authStatus()
}

export const COOKIE_BROWSERS = ['firefox', 'chrome', 'edge', 'brave', 'chromium', 'opera', 'vivaldi'] as const

/**
 * Salin cookie dari browser yang sudah login ke YouTube, memakai yt-dlp (--cookies-from-browser) untuk
 * membacanya lalu menyimpannya ke berkas sementara yang langsung dihapus. Kode galat (message):
 * BROWSER_LOCKED (tutup browsernya dulu), BROWSER_ENCRYPTED (Chrome/Edge/Brave baru mengenkripsi cookie
 * sehingga tidak terbaca; coba Firefox atau cookies.txt), BROWSER_NOT_FOUND, BROWSER_NOT_SIGNED_IN.
 */
export async function importFromBrowser(browser: unknown): Promise<AuthStatus> {
  if (typeof browser !== 'string' || !(COOKIE_BROWSERS as readonly string[]).includes(browser)) {
    throw new AppException('INVALID_INPUT', 'Invalid browser')
  }
  const bin = ytdlpPath()
  if (!existsSync(bin)) throw new AppException('YTDLP_MISSING', 'yt-dlp not found')
  const out = join(app.getPath('temp'), `ytm-cookies-${randomUUID()}.txt`)
  try {
    const stderr = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        bin,
        ['--cookies-from-browser', browser, '--cookies', out, '--simulate', '--no-playlist', '--no-warnings', 'https://www.youtube.com/watch?v=jNQXAC9IVRw'],
        { windowsHide: true }
      )
      let err = ''
      const timer = setTimeout(() => {
        child.kill()
        reject(new AppException('UNKNOWN', 'timeout'))
      }, 90_000)
      child.stderr.on('data', (d: Buffer) => (err = (err + d.toString()).slice(-4000)))
      child.on('error', (e) => {
        clearTimeout(timer)
        reject(e)
      })
      child.on('close', () => {
        clearTimeout(timer)
        resolve(err)
      })
    })
    if (existsSync(out)) await applyNetscapeCookies(readFileSync(out, 'utf8'))
    if (!(await hasCookieLogin())) {
      const low = stderr.toLowerCase()
      const code = /could not copy|database is locked|permission denied|being used by another/.test(low)
        ? 'BROWSER_LOCKED'
        : /dpapi|decrypt|v20|app.?bound/.test(low)
          ? 'BROWSER_ENCRYPTED'
          : /could not find|no such file|not found|unable to find/.test(low)
            ? 'BROWSER_NOT_FOUND'
            : 'BROWSER_NOT_SIGNED_IN'
      throw new AppException('UNKNOWN', code)
    }
    clearCredentials() // cookie jadi satu-satunya sumber login
    return authStatus()
  } finally {
    rmSync(out, { force: true }) // berisi kredensial: jangan tinggalkan di disk
  }
}

export async function logout(): Promise<void> {
  clearCredentials()
  const ses = session.fromPartition(PARTITION)
  await ses.clearStorageData()
  await ses.clearCache()
  sweepAuthTemp()
}

/**
 * Nama/e-mail/foto akun Google dari sesi login aplikasi (layanan ListAccounts yang juga dipakai Chrome).
 * Hanya bisa bila login lewat jendela Google / cookie; null bila gagal. Tidak ada data yang dikirim ke pihak lain.
 */
export async function googleAccountInfo(): Promise<{ name: string; handle?: string; photo?: string } | null> {
  try {
    const ses = session.fromPartition(PARTITION)
    const res = await ses.fetch('https://accounts.google.com/ListAccounts?gpsia=1&source=ChromiumBrowser&json=standard', {
      method: 'POST', // Chromium memanggil layanan ini dengan POST (GET dijawab 400)
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://accounts.google.com' },
      body: ''
    })
    const body = await res.text()
    if (!res.ok) return null
    const raw = body.replace(/^\)\]\}'\s*/, '')
    const data: unknown = JSON.parse(raw)
    const list = Array.isArray(data) ? data[1] : null
    if (!Array.isArray(list)) return null
    // Entri: ["gaia.l.a", <aktif>, nama, email, foto, ...]; pilih yang pertama (akun aktif).
    const row = list.find((r: unknown) => Array.isArray(r) && typeof r[2] === 'string' && r[2].trim()) as unknown[] | undefined
    if (!row) return null
    const photo = typeof row[4] === 'string' && /^https:\/\//.test(row[4]) ? row[4] : undefined
    const ytHandle = await youtubeHandle()
    return { name: String(row[2]).trim(), handle: ytHandle, photo }
  } catch (e) {
    console.warn('[auth] ListAccounts gagal:', e instanceof Error ? e.message : e)
    return null
  }
}

/** Username YouTube (@handle) dari endpoint pengganti akun milik situs YouTube; undefined bila tidak ditemukan. */
async function youtubeHandle(): Promise<string | undefined> {
  try {
    const ses = session.fromPartition(PARTITION)
    const res = await ses.fetch('https://www.youtube.com/getAccountSwitcherEndpoint', { headers: { Accept: 'application/json' } })
    const body = await res.text()
    const m = /"channelHandle"\s*:\s*\{\s*"simpleText"\s*:\s*"(@[^"\\\s]{1,60})"/.exec(body)
    if (!m) console.warn('[auth] handle YouTube tidak ditemukan; status', res.status, 'panjang', body.length)
    return m?.[1]
  } catch (e) {
    console.warn('[auth] handle YouTube gagal:', e instanceof Error ? e.message : e)
    return undefined
  }
}
