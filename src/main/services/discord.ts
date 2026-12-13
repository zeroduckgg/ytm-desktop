import { connect, type Socket } from 'node:net'
import { randomUUID } from 'node:crypto'
import type { PlayerSnapshot } from '../../shared/types'

/** Discord Rich Presence lewat IPC (named pipe) — tanpa library eksternal. Hanya aktif jika Application ID diisi. */

export function encodeFrame(op: number, data: unknown): Buffer {
  const json = Buffer.from(JSON.stringify(data), 'utf8')
  const head = Buffer.alloc(8)
  head.writeUInt32LE(op, 0)
  head.writeUInt32LE(json.length, 4)
  return Buffer.concat([head, json])
}

/** Memecah buffer menjadi frame utuh; mengembalikan sisa byte yang belum lengkap. */
export function decodeFrames(buf: Buffer): { frames: Array<{ op: number; data: unknown }>; rest: Buffer } {
  const frames: Array<{ op: number; data: unknown }> = []
  let off = 0
  while (buf.length - off >= 8) {
    const op = buf.readUInt32LE(off)
    const len = buf.readUInt32LE(off + 4)
    if (len > 1 << 20) return { frames, rest: Buffer.alloc(0) } // data rusak
    if (buf.length - off - 8 < len) break
    try {
      frames.push({ op, data: JSON.parse(buf.subarray(off + 8, off + 8 + len).toString('utf8')) })
    } catch {
      /* lewati frame rusak */
    }
    off += 8 + len
  }
  return { frames, rest: buf.subarray(off) }
}

type Activity = Record<string, unknown> | null

const pad = (s: string): string => (s.length >= 2 ? s.slice(0, 128) : s.padEnd(2, '​'))

export function buildActivity(snap: PlayerSnapshot, nowMs: number): Activity {
  if (!snap.track || snap.status !== 'playing') return null
  return {
    type: 2, // Listening
    details: pad(snap.track.title),
    state: pad(snap.track.artist || 'YouTube Music'),
    timestamps: { start: Math.floor(nowMs - snap.position * 1000) },
    ...(snap.track.thumbnail ? { assets: { large_image: snap.track.thumbnail, large_text: snap.track.title.slice(0, 128) } } : {})
  }
}

class DiscordRpc {
  private clientId = ''
  private sock: Socket | null = null
  private ready = false
  private buf: Buffer = Buffer.alloc(0)
  private retry: NodeJS.Timeout | null = null
  private activity: Activity = null

  configure(clientId: string): void {
    if (clientId === this.clientId) return
    this.stop()
    this.clientId = clientId
    if (clientId && process.platform === 'win32') this.open(0)
  }

  stop(): void {
    if (this.retry) clearTimeout(this.retry)
    this.retry = null
    this.sock?.destroy()
    this.sock = null
    this.ready = false
  }

  setActivity(a: Activity): void {
    this.activity = a
    if (this.ready) this.send()
  }

  private open(index: number): void {
    const s = connect(`\\\\?\\pipe\\discord-ipc-${index}`)
    this.sock = s
    this.buf = Buffer.alloc(0)
    s.on('connect', () => s.write(encodeFrame(0, { v: 1, client_id: this.clientId })))
    s.on('data', (d) => {
      const { frames, rest } = decodeFrames(Buffer.concat([this.buf, d]))
      this.buf = rest
      for (const f of frames) {
        const msg = f.data as { evt?: string }
        if (f.op === 3) s.write(encodeFrame(4, f.data)) // ping -> pong
        else if (msg.evt === 'READY') {
          this.ready = true
          this.send()
        }
      }
    })
    s.on('error', () => {
      s.destroy()
      if (this.sock !== s) return
      if (index < 9) this.open(index + 1)
      else this.scheduleRetry()
    })
    s.on('close', () => {
      if (this.sock !== s) return
      this.ready = false
      this.scheduleRetry()
    })
  }

  private scheduleRetry(): void {
    if (this.retry || !this.clientId) return
    this.retry = setTimeout(() => {
      this.retry = null
      if (this.clientId) this.open(0)
    }, 15_000)
  }

  private send(): void {
    this.sock?.write(
      encodeFrame(1, {
        cmd: 'SET_ACTIVITY',
        args: { pid: process.pid, ...(this.activity ? { activity: this.activity } : {}) },
        nonce: randomUUID()
      })
    )
  }
}

export const discord = new DiscordRpc()
