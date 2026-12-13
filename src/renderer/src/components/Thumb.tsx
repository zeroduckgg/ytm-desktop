import { useState } from 'react'
import { Music2 } from 'lucide-react'

/**
 * URL sampul YouTube/Google (…=w544-h544-…) diminta dalam ukuran yang lebih kecil. Gambar yang sudah didekode
 * memakan ±4 byte/piksel, jadi 100 sampul 544px ≈ 120 MB, sedangkan 226px ≈ 20 MB. Hanya memperkecil, tidak memperbesar.
 */
export function sizedThumb(src: string, max: number): string {
  if (!/^https:\/\/[a-z0-9.-]*(googleusercontent|ggpht)\.com\//i.test(src)) return src
  return src.replace(/=w(\d+)-h(\d+)/, (m, w: string, h: string) => {
    const W = Number(w)
    const H = Number(h)
    if (!W || !H || Math.max(W, H) <= max) return m
    const k = max / Math.max(W, H)
    return `=w${Math.round(W * k)}-h${Math.round(H * k)}`
  })
}

interface Props {
  src?: string
  /** Sisi terpanjang (px) yang dibutuhkan; default 256 cukup untuk kartu dan baris daftar. */
  size?: number
  alt?: string
  rounded?: 'md' | 'xl' | 'full'
  className?: string
}

/** Gambar sampul dengan fallback ikon jika URL kosong / gagal dimuat. */
export function Thumb({ src, alt = '', rounded = 'md', className = '', size = 256 }: Props): JSX.Element {
  const [failed, setFailed] = useState(false)
  const radius = rounded === 'full' ? 'rounded-full' : rounded === 'xl' ? 'rounded-2xl' : 'rounded-md'

  if (!src || failed) {
    return (
      <div className={`flex items-center justify-center bg-elevated text-muted ${radius} ${className}`}>
        <Music2 size={20} />
      </div>
    )
  }
  return (
    <img
      src={sizedThumb(src, size)}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`block object-cover bg-elevated ${radius} ${className}`}
    />
  )
}
