import type { PlayerSnapshot } from '../../shared/types'

export interface ScrobbleMeta {
  id: string
  title: string
  artist: string
  album?: string
}

export interface ScrobbleEvents {
  /** kirim "sedang mendengarkan" */
  playingNow?: ScrobbleMeta
  /** kirim listen final (waktu mulai dalam detik Unix) */
  listen?: { meta: ScrobbleMeta; listenedAt: number }
}

interface Current {
  meta: ScrobbleMeta
  startedAt: number
  played: number
  lastPos: number
  nowSent: boolean
  submitted: boolean
}

/**
 * Aturan scrobble standar: lagu >= 30 dtk dihitung bila didengarkan >= 50% durasi atau >= 4 menit.
 * Waktu didengar dijumlahkan dari kemajuan posisi saat status "playing" (lompatan/seek diabaikan).
 */
export class ScrobbleTracker {
  private cur: Current | null = null

  update(snap: PlayerSnapshot, nowSec: number): ScrobbleEvents {
    const ev: ScrobbleEvents = {}
    if (!snap.track) {
      this.cur = null
      return ev
    }
    const meta: ScrobbleMeta = { id: snap.track.id, title: snap.track.title, artist: snap.track.artist }

    // Lagu baru, atau lagu yang sama diputar ulang dari awal setelah sudah dihitung (repeat one).
    const restarted = this.cur && this.cur.meta.id === meta.id && this.cur.submitted && snap.position + 10 < this.cur.lastPos
    if (!this.cur || this.cur.meta.id !== meta.id || restarted) {
      this.cur = { meta, startedAt: nowSec - snap.position, played: 0, lastPos: snap.position, nowSent: false, submitted: false }
    }
    const c = this.cur

    if (snap.status === 'playing') {
      const delta = snap.position - c.lastPos
      if (delta > 0 && delta < 5) c.played += delta
      if (!c.nowSent) {
        c.nowSent = true
        ev.playingNow = meta
      }
      if (!c.submitted && snap.duration >= 30 && c.played >= Math.min(snap.duration / 2, 240)) {
        c.submitted = true
        ev.listen = { meta, listenedAt: Math.floor(c.startedAt) }
      }
    }
    c.lastPos = snap.position
    return ev
  }
}
