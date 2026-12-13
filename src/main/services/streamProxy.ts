import http from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { extname } from 'node:path'
import { Readable } from 'node:stream'
import { downloads } from './downloader'
import { invalidateAudioUrl, resolveAudioUrl } from './youtube'
import { appFetch } from './netProxy'

/**
 * Proxy HTTP lokal (loopback saja) untuk elemen <audio>:
 *  - /stream/<videoId>  : meneruskan stream googlevideo dengan header yang benar + Range (seek).
 *  - /local/<jobId>     : memutar file hasil download dari disk (Range didukung), tanpa internet.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

const MIME: Record<string, string> = { '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.opus': 'audio/ogg' }

let server: http.Server | null = null
let port = 0

function fetchUpstream(url: string, req: http.IncomingMessage, signal: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Origin: 'https://music.youtube.com',
    Referer: 'https://music.youtube.com/'
  }
  if (req.headers.range) headers.Range = String(req.headers.range)
  return appFetch(url, { headers, signal })
}

function serveLocal(req: http.IncomingMessage, res: http.ServerResponse, jobId: string): void {
  const file = downloads.filePathOf(jobId) // hanya file milik job 'done' yang terdaftar; path tidak datang dari URL
  if (!file || !existsSync(file)) {
    res.writeHead(404).end()
    return
  }
  const size = statSync(file).size
  let start = 0
  let end = size - 1
  let status = 200

  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
  if (m && (m[1] || m[2])) {
    if (m[1] === '') {
      start = Math.max(0, size - Number(m[2])) // suffix range: "bytes=-N"
    } else {
      start = Number(m[1])
      if (m[2]) end = Math.min(end, Number(m[2]))
    }
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
      return
    }
    status = 206
  }

  const headers: Record<string, string> = {
    'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  }
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${size}`
  res.writeHead(status, headers)

  if (req.method === 'HEAD') {
    res.end()
    return
  }
  const stream = createReadStream(file, { start, end })
  stream.on('error', () => res.destroy())
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

async function serveRemote(req: http.IncomingMessage, res: http.ServerResponse, id: string): Promise<void> {
  const abort = new AbortController()
  res.on('close', () => abort.abort())

  let upstream = await fetchUpstream(await resolveAudioUrl(id), req, abort.signal)
  if (upstream.status === 403 || upstream.status === 410) {
    // URL kedaluwarsa / ditolak: ambil URL baru sekali.
    invalidateAudioUrl(id)
    upstream = await fetchUpstream(await resolveAudioUrl(id, true), req, abort.signal)
  }

  const headers: Record<string, string> = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }
  for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
    const v = upstream.headers.get(h)
    if (v) headers[h] = v
  }
  res.writeHead(upstream.status, headers)

  if (req.method === 'HEAD' || !upstream.body) {
    res.end()
    return
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Readable.fromWeb(upstream.body as any)
    .on('error', () => res.destroy())
    .pipe(res)
}

async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  try {
    // Lindungi dari DNS rebinding: hanya terima Host persis loopback:port.
    if (req.headers.host !== `127.0.0.1:${port}`) {
      res.writeHead(403).end()
      return
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }

    const path = (req.url ?? '').split('?')[0]
    const local = /^\/local\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(path)
    if (local) {
      serveLocal(req, res, local[1])
      return
    }
    const remote = /^\/stream\/([A-Za-z0-9_-]{11})$/.exec(path)
    if (remote) {
      await serveRemote(req, res, remote[1])
      return
    }
    res.writeHead(404).end()
  } catch (e) {
    if (!res.headersSent) res.writeHead(502)
    res.end()
    if ((e as { name?: string })?.name !== 'AbortError') console.warn('[proxy]', e instanceof Error ? e.message : e)
  }
}

export async function startStreamProxy(): Promise<number> {
  if (server) return port
  const s = http.createServer((req, res) => void handle(req, res))
  await new Promise<void>((resolve, reject) => {
    s.once('error', reject)
    s.listen(0, '127.0.0.1', () => resolve())
  })
  server = s
  port = (s.address() as AddressInfo).port
  return port
}

export function stopStreamProxy(): void {
  server?.close()
  server = null
}

export function getProxyUrl(videoId: string): string {
  return `http://127.0.0.1:${port}/stream/${videoId}`
}

export function getLocalUrl(jobId: string): string {
  return `http://127.0.0.1:${port}/local/${jobId}`
}
