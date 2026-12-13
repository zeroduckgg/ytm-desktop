/**
 * Mengambil ID playlist YouTube dari tautan atau ID mentah.
 * Menerima: https://music.youtube.com/playlist?list=PL..., https://www.youtube.com/watch?v=...&list=PL..., atau "PL..." langsung.
 * Mengembalikan null jika tidak dikenali.
 */
const ID = /^[A-Za-z0-9_-]{10,64}$/
const KNOWN_PREFIX = /^(PL|OLAK5uy_|RDCLAK|UU|FL|LL|RD)/

export function parsePlaylistId(input: string): string | null {
  const raw = input.trim()
  if (!raw || raw.length > 500) return null

  let id: string | null = null
  if (/^[A-Za-z0-9_-]+$/.test(raw)) {
    id = raw
  } else {
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
      if (!/(^|\.)youtube\.com$/.test(u.hostname) && u.hostname !== 'youtu.be') return null
      id = u.searchParams.get('list')
      // browse/VL<id> (tautan dari aplikasi web)
      if (!id) {
        const m = /\/browse\/VL([A-Za-z0-9_-]+)/.exec(u.pathname)
        id = m ? m[1] : null
      }
    } catch {
      return null
    }
  }
  if (!id) return null
  if (id.startsWith('VL')) id = id.slice(2)
  return ID.test(id) && KNOWN_PREFIX.test(id) ? id : null
}

/** Mix/radio otomatis (RD...) tidak punya halaman playlist biasa; harus dibuka lewat endpoint "next". RDCLAK = playlist kurasi (biasa). */
export const isMixId = (id: string): boolean => id.startsWith('RD') && !id.startsWith('RDCLAK')
