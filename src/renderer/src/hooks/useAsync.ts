import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppError, Result } from '@shared/types'

interface State<T> {
  loading: boolean
  data: T | null
  error: AppError | null
}

const cache = new Map<string, { at: number; data: unknown }>()
const CACHE_MAX = 10 // batasi memori: buang entri tertua


/** Buang semua cache memori (dipakai tombol muat ulang). */
export const clearAsyncCache = (): void => cache.clear()

/**
 * Memuat data async berdasarkan `key` (berganti key = muat ulang), dengan:
 * - pembatalan hasil usang saat key berubah / komponen unmount,
 * - cache memori opsional (`cacheMs`) supaya Home/Explore tidak diambil ulang tiap pindah halaman,
 * - `reload()` yang melewati cache.
 */
export function useAsync<T>(
  key: string,
  fetcher: () => Promise<Result<T>>,
  cacheMs = 0
): State<T> & { reload: () => void } {
  const [state, setState] = useState<State<T>>({ loading: true, data: null, error: null })
  const [nonce, setNonce] = useState(0)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  useEffect(() => {
    let alive = true

    const hit = cacheMs > 0 ? cache.get(key) : undefined
    if (hit && Date.now() - hit.at < cacheMs) {
      setState({ loading: false, data: hit.data as T, error: null })
      return
    }

    setState({ loading: true, data: null, error: null })
    void fetcherRef.current().then((res) => {
      if (!alive) return
      if (res.ok) {
        if (cacheMs > 0) {
          cache.delete(key)
          cache.set(key, { at: Date.now(), data: res.data })
          if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
        }
        setState({ loading: false, data: res.data, error: null })
      } else {
        setState({ loading: false, data: null, error: res.error })
      }
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce, cacheMs])

  const reload = useCallback(() => {
    cache.delete(key)
    setNonce((n) => n + 1)
  }, [key])

  return { ...state, reload }
}
