import type { Track } from '../../shared/types'

/** Karakter terlarang di nama file Windows (+ karakter kontrol). */
const ILLEGAL = /[<>:"/\\|?*\u0000-\u001f]/g
/** Nama perangkat yang dicadangkan Windows (CON, NUL, COM1, ...). */
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i
const MAX_SEGMENT_CHARS = 120

export const MAX_TEMPLATE_SEGMENTS = 4

/** Membersihkan satu segmen path (nama file atau nama folder) agar aman di Windows. */
export function sanitizeSegment(input: string): string {
  let s = input.replace(ILLEGAL, '_').replace(/\s+/g, ' ').trim()
  s = s.replace(/[. ]+$/g, '') // Windows menolak nama yang berakhiran titik / spasi
  s = s.replace(/^\.+/, '') // hindari file tersembunyi dan ".."
  if (RESERVED.test(s)) s = `_${s}`
  const chars = Array.from(s)
  if (chars.length > MAX_SEGMENT_CHARS) s = chars.slice(0, MAX_SEGMENT_CHARS).join('').trimEnd()
  return s
}

export function splitTemplate(template: string): string[] {
  return template
    .split(/[\\/]+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

export function isValidTemplate(template: unknown): template is string {
  if (typeof template !== 'string') return false
  const t = template.trim()
  return t.length > 0 && t.length <= 200 && t.includes('{title}') && splitTemplate(t).length <= MAX_TEMPLATE_SEGMENTS
}

/**
 * Menghasilkan segmen path relatif TANPA ekstensi: [...folder, namaFile].
 * Placeholder: {artist} {artists} {title} {album} {year} {id}. "/" atau "\" pada template membuat subfolder;
 * "/" di dalam nilai (mis. "AC/DC") diganti "_" sehingga tidak bisa membuat folder atau keluar dari direktori tujuan.
 */
export function renderTemplate(template: string, track: Track, year?: string): string[] {
  const artist = track.artists.map((a) => a.name).filter(Boolean).join(', ')
  const values: Record<string, string> = {
    artist,
    artists: artist,
    title: track.title,
    album: track.album?.name ?? '',
    year: year ?? track.year ?? '',
    id: track.id
  }

  const render = (segment: string): string =>
    sanitizeSegment(
      segment.replace(/\{(\w+)\}/g, (_m, key: string) => (values[key.toLowerCase()] ?? '').replace(ILLEGAL, '_'))
    )

  const rendered = splitTemplate(template).slice(0, MAX_TEMPLATE_SEGMENTS).map(render)
  const fileName = rendered.pop() || sanitizeSegment(track.title) || track.id
  return [...rendered.filter(Boolean), fileName]
}
