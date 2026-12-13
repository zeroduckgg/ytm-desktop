import { useEffect, useState } from 'react'
import type { Track } from '@shared/types'
import { useLibrary } from '../store/library'

const TTL = 30 * 60_000
let cache: { key: string; at: number; tracks: Track[]; seeds: Track[] } | null = null

/** Pilih sampai 3 lagu terakhir yang berbeda dari riwayat + 1 favorit acak sebagai "benih" rekomendasi. */
export function pickSeeds(history: Track[], favorites: Track[], rand: () => number = Math.random): Track[] {
  const seeds: Track[] = []
  const seen = new Set<string>()
  for (const t of history) {
    if (seen.has(t.id)) continue
    seen.add(t.id)
    seeds.push(t)
    if (seeds.length === 3) break
  }
  const pool = favorites.filter((t) => !seen.has(t.id))
  if (pool.length > 0) seeds.push(pool[Math.floor(rand() * pool.length)])
  return seeds
}

/** Gabungkan beberapa daftar secara bergantian, buang duplikat dan lagu yang sudah dikenal. */
export function mergeRecommendations(lists: Track[][], exclude: Set<string>, limit = 24): Track[] {
  const out: Track[] = []
  const seen = new Set(exclude)
  const longest = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < longest && out.length < limit; i++) {
    for (const l of lists) {
      const t = l[i]
      if (!t || seen.has(t.id)) continue
      seen.add(t.id)
      out.push(t)
      if (out.length >= limit) break
    }
  }
  return out
}

/**
 * Rekomendasi pribadi untuk Beranda: radio dari lagu yang baru diputar + satu favorit, tanpa lagu yang sudah
 * ada di riwayat/favorit. Semua dihitung di perangkat dari data lokal; hasil disimpan di memori 30 menit.
 */
export function useRecommendations(): { tracks: Track[]; seeds: Track[]; loading: boolean } {
  const history = useLibrary((s) => s.history)
  const favorites = useLibrary((s) => s.favorites)
  const refreshHistory = useLibrary((s) => s.refreshHistory)
  const [state, setState] = useState<{ tracks: Track[]; seeds: Track[]; loading: boolean }>({
    tracks: cache?.tracks ?? [],
    seeds: cache?.seeds ?? [],
    loading: false
  })

  useEffect(() => {
    void refreshHistory()
  }, [refreshHistory])

  const historyKey = history
    .slice(0, 3)
    .map((t) => t.id)
    .join(',')

  useEffect(() => {
    if (history.length === 0 && favorites.length === 0) return
    if (cache && cache.key === historyKey && Date.now() - cache.at < TTL) {
      setState({ tracks: cache.tracks, seeds: cache.seeds, loading: false })
      return
    }
    const seeds = pickSeeds(history, favorites)
    if (seeds.length === 0) return
    let cancelled = false
    setState((s) => ({ ...s, loading: true }))
    void Promise.all(seeds.map((s) => window.api.radio(s.id))).then((results) => {
      if (cancelled) return
      const lists = results.map((r) => (r.ok ? r.data : []))
      const known = new Set<string>([...history.slice(0, 100).map((t) => t.id), ...favorites.map((t) => t.id), ...seeds.map((t) => t.id)])
      const tracks = mergeRecommendations(lists, known)
      if (tracks.length > 0) cache = { key: historyKey, at: Date.now(), tracks, seeds }
      setState({ tracks, seeds, loading: false })
    })
    return () => {
      cancelled = true
    }
    // favorites hanya dipakai saat menghitung; perubahan favorit tidak perlu memicu hitung ulang.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyKey, history.length === 0, favorites.length === 0])

  return state
}
