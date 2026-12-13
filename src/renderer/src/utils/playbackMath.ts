/** Fungsi murni untuk fitur pemutaran (mudah diuji). */

/** Pengali volume 0..1 untuk fade-in di awal dan fade-out di akhir lagu. fadeSec <= 0 → selalu 1. */
export function fadeFactor(position: number, duration: number, fadeSec: number): number {
  if (!(fadeSec > 0) || !Number.isFinite(position)) return 1
  const fadeIn = Math.min(1, Math.max(0, position / fadeSec))
  const remaining = Number.isFinite(duration) && duration > 0 ? duration - position : Infinity
  const fadeOut = Math.min(1, Math.max(0, remaining / fadeSec))
  return Math.min(fadeIn, fadeOut)
}

/** Posisi tujuan bila pemutaran melewati titik B pada loop A-B; null bila tidak perlu lompat. */
export function abLoopTarget(position: number, a: number | null, b: number | null): number | null {
  if (a === null || b === null || b <= a) return null
  return position >= b || position < a - 0.5 ? a : null
}

/** Akhir segmen yang sedang berlangsung di posisi ini (untuk dilompati), atau null. */
export function skipTarget(position: number, segments: ReadonlyArray<{ start: number; end: number }>, duration: number): number | null {
  for (const s of segments) {
    if (position >= s.start && position < s.end - 0.25) {
      // Segmen sampai akhir lagu: lompat tepat sebelum akhir agar 'ended' tetap terpicu.
      return Number.isFinite(duration) && duration > 0 ? Math.min(s.end, duration - 0.05) : s.end
    }
  }
  return null
}

/** RMS sampel time-domain 8-bit (128 = hening). Hening bila di bawah ambang (0..1 dari skala penuh). */
export function isSilent(samples: ArrayLike<number>, threshold = 0.012): boolean {
  if (samples.length === 0) return false
  let sum = 0
  for (let i = 0; i < samples.length; i++) {
    const v = (samples[i] - 128) / 128
    sum += v * v
  }
  return Math.sqrt(sum / samples.length) < threshold
}

/** Menit sisa (dibulatkan ke atas) dari waktu akhir sleep timer, 0 bila sudah lewat. */
export function sleepRemainingMin(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 60000))
}
