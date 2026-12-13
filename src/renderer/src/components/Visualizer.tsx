import { useEffect, useRef } from 'react'
import { getAnalyser } from '../audio/eq'
import { usePlayer } from '../store/player'

const BARS = 40

/** Visualizer batang sederhana dari AnalyserNode. Hanya menggambar saat lagu diputar dan komponen tampil. */
export function Visualizer({ className = '' }: { className?: string }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const playing = usePlayer((s) => s.status === 'playing')

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const g = canvas.getContext('2d')
    if (!g) return
    const an = playing ? getAnalyser() : null
    const data = new Uint8Array(an?.frequencyBinCount ?? 0)
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--c-accent').trim().replace(/ /g, ',') || '255,77,77'
    let raf = 0
    const draw = (): void => {
      const w = canvas.width
      const h = canvas.height
      g.clearRect(0, 0, w, h)
      if (an) an.getByteFrequencyData(data)
      const step = Math.max(1, Math.floor((data.length * 0.75) / BARS)) // abaikan 25% frekuensi tertinggi (hampir selalu kosong)
      const bw = w / BARS
      for (let i = 0; i < BARS; i++) {
        const v = an ? data[Math.min(data.length - 1, i * step)] / 255 : 0
        const bh = Math.max(2, v * h)
        g.fillStyle = `rgba(${accent},${0.35 + v * 0.65})`
        g.fillRect(i * bw + 1, h - bh, Math.max(1, bw - 2), bh)
      }
      raf = requestAnimationFrame(draw)
    }
    if (an) draw()
    else {
      g.clearRect(0, 0, canvas.width, canvas.height)
    }
    return () => cancelAnimationFrame(raf)
  }, [playing])

  return <canvas ref={ref} width={460} height={48} aria-hidden className={`h-12 w-full ${className}`} />
}
