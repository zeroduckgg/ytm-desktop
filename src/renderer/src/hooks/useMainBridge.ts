import { useEffect } from 'react'
import type { PlayerSnapshot } from '@shared/types'
import { tr } from '../store/lang'
import { useLibrary } from '../store/library'
import { useToast } from '../store/toast'
import { usePlayer } from '../store/player'
import { artistsText } from '../utils/format'

/**
 * Jembatan renderer utama -> main process:
 *  1) kirim snapshot pemutar (tray, mini player, notifikasi),
 *  2) Media Session API -> Chromium menampilkannya di Windows SMTC (overlay media / lock screen)
 *     dan tombol di sana memanggil handler di bawah.
 */
export function useMainBridge(): void {
  useEffect(() => {
    let lastKey = ''
    let lastSent = 0

    const snapshot = (): PlayerSnapshot => {
      const s = usePlayer.getState()
      const track = s.queue[s.index]
      return {
        track: track ? { id: track.id, title: track.title, artist: artistsText(track), thumbnail: track.thumbnail } : null,
        status: s.status,
        position: s.position,
        duration: s.duration,
        fav: track ? useLibrary.getState().favIds.has(track.id) : false,
        muted: s.muted
      }
    }

    // Simpan sesi (antrian + posisi) agar bisa dilanjutkan saat aplikasi dibuka lagi. Dibatasi 200 lagu di sekitar lagu aktif.
    const saveSession = (): void => {
      const s = usePlayer.getState()
      if (s.queue.length === 0 || s.index < 0) return
      const start = Math.max(0, s.index - 20)
      window.api.sessionSave({ queue: s.queue.slice(start, start + 200), index: s.index - start, position: s.position })
    }

    // Segera saat lagu/status berubah; selain itu paling cepat tiap 1 dtk (posisi).
    let historyId: string | null = null
    const unsubSnapshot = usePlayer.subscribe((s) => {
      const track = s.queue[s.index]
      const key = `${track?.id ?? ''}|${s.status}|${s.muted ? 1 : 0}`
      const now = Date.now()
      if (key !== lastKey || now - lastSent >= 1000) {
        const trackChanged = key.split('|')[0] !== lastKey.split('|')[0]
        lastKey = key
        lastSent = now
        window.api.sendPlayerState(snapshot())
        if (trackChanged) saveSession()
      }
      // Riwayat: catat sekali setiap lagu mulai benar-benar diputar.
      if (s.status === 'playing' && track && track.id !== historyId) {
        historyId = track.id
        void window.api.historyAdd(track)
      }
    })
    const unsubFav = useLibrary.subscribe((s, prev) => {
      if (s.favIds !== prev.favIds) window.api.sendPlayerState(snapshot())
    })
    const unsubUpdate = window.api.onUpdateFound((i) => useToast.getState().push(tr('update.found', { v: i.latest ?? '' })))
    const unsubReady = window.api.onUpdateReady((v) => useToast.getState().push(tr('update.ready', { v })))
    const sessionTimer = window.setInterval(saveSession, 10_000)
    window.addEventListener('pagehide', saveSession)

    // Lanjutkan sesi terakhir (dalam keadaan jeda).
    void window.api.sessionLoad().then((res) => {
      if (res.ok && res.data) usePlayer.getState().restoreSession(res.data)
    })

    const ms = 'mediaSession' in navigator ? navigator.mediaSession : null
    let unsubSession: (() => void) | null = null
    if (ms) {
      const p = (): ReturnType<typeof usePlayer.getState> => usePlayer.getState()
      const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
        ['play', () => p().status !== 'playing' && p().togglePlay()],
        ['pause', () => p().status === 'playing' && p().togglePlay()],
        ['previoustrack', () => p().prev()],
        ['nexttrack', () => p().next()],
        ['stop', () => p().stop()],
        ['seekto', (d) => typeof d.seekTime === 'number' && p().seek(d.seekTime)]
      ]
      for (const [action, handler] of handlers) {
        try {
          ms.setActionHandler(action, handler)
        } catch {
          /* aksi tidak didukung */
        }
      }

      let shownId: string | null = null
      let lastPos = 0
      unsubSession = usePlayer.subscribe((s) => {
        const track = s.queue[s.index]
        if ((track?.id ?? null) !== shownId) {
          shownId = track?.id ?? null
          ms.metadata = track
            ? new MediaMetadata({
                title: track.title,
                artist: artistsText(track),
                album: track.album?.name ?? '',
                artwork: track.thumbnail ? [{ src: track.thumbnail, sizes: '512x512' }] : []
              })
            : null
        }
        ms.playbackState = s.status === 'playing' || s.status === 'loading' ? 'playing' : s.status === 'paused' ? 'paused' : 'none'
        const now = Date.now()
        if (s.duration > 0 && s.position <= s.duration && now - lastPos > 1000) {
          lastPos = now
          try {
            ms.setPositionState({ duration: s.duration, position: s.position, playbackRate: 1 })
          } catch {
            /* nilai tidak valid sesaat */
          }
        }
      })
    }

    return () => {
      unsubSnapshot()
      unsubFav()
      unsubUpdate()
      unsubReady()
      unsubSession?.()
      window.clearInterval(sessionTimer)
      window.removeEventListener('pagehide', saveSession)
    }
  }, [])
}
