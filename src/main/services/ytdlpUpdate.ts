import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { YtDlpInfo } from '../../shared/types'
import { prepareUserYtdlp, ytdlpPath } from './binaries'

let updating = false
let lastResult: string | undefined
let version: string | null = null

function run(bin: string, args: string[], timeoutMs: number): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { windowsHide: true })
    let out = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.on('data', (d: Buffer) => (out += d.toString()))
    child.stderr.on('data', (d: Buffer) => (out += d.toString()))
    child.on('error', (e) => {
      clearTimeout(timer)
      resolve({ code: -1, out: e.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, out: out.trim() })
    })
  })
}

async function readVersion(): Promise<string | null> {
  const bin = ytdlpPath()
  if (!existsSync(bin)) return null
  const r = await run(bin, ['--version'], 15_000)
  return r.code === 0 ? r.out.split(/\r?\n/)[0] || null : null
}

export async function getYtDlpInfo(): Promise<YtDlpInfo> {
  if (!version) version = await readVersion()
  return { version, updating, lastResult }
}

/** Memeriksa dan memasang pembaruan yt-dlp (`yt-dlp -U`). Aman dipanggil berulang; tidak pernah melempar error. */
export async function updateYtDlp(): Promise<YtDlpInfo> {
  if (updating) return getYtDlpInfo()
  updating = true
  try {
    const bin = await prepareUserYtdlp()
    if (!bin) {
      lastResult = 'yt-dlp not found'
      return { version: null, updating: false, lastResult }
    }
    const before = await readVersion()
    const r = await run(bin, ['-U', '--no-colors'], 120_000)
    version = await readVersion()
    if (r.code !== 0) lastResult = `update failed: ${r.out.split(/\r?\n/).pop() ?? r.code}`
    else lastResult = version && before && version !== before ? `updated ${before} → ${version}` : 'up to date'
    console.log('[yt-dlp]', lastResult)
  } finally {
    updating = false
  }
  return { version, updating: false, lastResult }
}
