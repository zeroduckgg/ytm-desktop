import type {
  AccountInfo,
  Album,
  AlbumRef,
  Artist,
  ArtistRef,
  DetailPage,
  Playlist,
  SearchItem,
  SearchType,
  Section,
  Track
} from '../../shared/types'
import { AppException } from './errors'
import { appFetch, customProxy } from './netProxy'
import { getAppSettings } from './appSettings'
import { cookieHeader, googleAccountInfo } from './auth'
import { loadCredentials, saveCredentials } from './oauth'
import { isMixId } from './playlistLink'
import { parseWatchNext } from './watchNext'
import { resolveWithYtDlp } from './ytdlp'

/* ------------------------------------------------------------------ */
/* Innertube client (lazy singleton)                                   */
/* ------------------------------------------------------------------ */

// Tipe youtubei.js sangat dinamis antar versi; permukaan yang dipakai dibatasi dan di-cast di sini.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Yt = any

let ytPromise: Promise<Yt> | null = null
let authPromise: Promise<Yt | null> | null = null

const clientOpts = () => ({
  lang: 'en',
  location: 'US',
  retrieve_player: false,
  // Dengan proxy kustom, permintaan YouTube harus lewat net.fetch (fetch Node mengabaikan proxy).
  ...(customProxy() ? { fetch: appFetch as never } : {})
})

/**
 * Klien tanpa login: dipakai untuk pencarian, Jelajahi, album, artis, playlist, radio. Klien yang sudah login
 * (OAuth/cookie) terbukti bisa membuat endpoint musik tertentu gagal, dan semua itu tidak butuh login.
 * retrieve_player: false -> tidak mengunduh/mem-parsing skrip pemutar YouTube di main process (CPU berat);
 * stream diambil lewat yt-dlp.
 */
function getYt(): Promise<Yt> {
  if (!ytPromise) {
    ytPromise = import('youtubei.js')
      .then((m) => m.Innertube.create(clientOpts()))
      .catch((e) => {
        ytPromise = null // izinkan retry (mis. saat awalnya offline)
        throw e
      })
  }
  return ytPromise
}

/** Klien yang sudah login (OAuth, atau cookie yang diimpor). null bila belum login atau login gagal dipakai. */
function getAuthedYt(): Promise<Yt | null> {
  if (!authPromise) {
    authPromise = import('youtubei.js')
      .then(async (m): Promise<Yt | null> => {
        const creds = loadCredentials()
        if (creds) {
          try {
            const yt: Yt = await m.Innertube.create(clientOpts())
            yt.session.on('update-credentials', (e: { credentials: Record<string, unknown> }) => saveCredentials(e.credentials))
            await yt.session.signIn(creds)
            return yt
          } catch (e) {
            console.warn('[auth] OAuth gagal dipakai:', e instanceof Error ? e.message : e)
            return null
          }
        }
        const cookie = await cookieHeader()
        return cookie ? m.Innertube.create({ ...clientOpts(), cookie }) : null
      })
      .catch((e) => {
        authPromise = null
        throw e
      })
  }
  return authPromise
}

let accountCache: AccountInfo | null | undefined

/** Nama/handle/foto akun yang sedang login (null bila belum login atau gagal dibaca). */
export async function getAccountInfo(): Promise<AccountInfo | null> {
  if (accountCache !== undefined) return accountCache
  try {
    const yt = await getAuthedYt()
    if (!yt) return (accountCache = null)
    const text = (v: unknown): string | undefined => {
      const o = v as { text?: string; simpleText?: string; toString?: () => string } | string | undefined
      const s = typeof o === 'string' ? o : (o?.simpleText ?? o?.text ?? undefined)
      return typeof s === 'string' && s.trim() && s !== '[object Object]' ? s.trim() : undefined
    }
    const photoOf = (v: unknown): string | undefined => {
      const arr = Array.isArray(v) ? v : (v as { thumbnails?: unknown[] } | undefined)?.thumbnails
      const u = (arr?.[0] as { url?: unknown } | undefined)?.url
      return typeof u === 'string' && /^https:\/\//.test(u) ? u : undefined
    }
    // Jalur 0: layanan akun Google (nama + e-mail + foto) lewat sesi login aplikasi.
    const g = await googleAccountInfo()
    if (g) return (accountCache = { name: g.name, handle: g.handle, photo: g.photo })
    // Jalur 1: parser bawaan youtubei.js (gagal "Page contents not found" untuk sebagian sesi).
    try {
      const info = await yt.account.getInfo()
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const item: any = info?.contents?.contents?.[0] ?? info?.contents?.[0]
      const name = text(item?.account_name)
      if (name) {
        return (accountCache = {
          name,
          handle: text(item?.channel_handle) ?? text(item?.account_byline),
          photo: photoOf(item?.account_photo)
        })
      }
    } catch (e) {
      console.warn('[auth] getInfo gagal, mencoba menu akun:', e instanceof Error ? e.message : e)
    }
    // Jalur 2: menu akun YouTube Music (data mentah), seperti yang dipakai situs music.youtube.com.
    for (const client of ['YTMUSIC', 'WEB'] as const) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const res: any = await yt.actions.execute('/account/account_menu', { client })
        // Struktur menu akun berubah-ubah: cari node yang punya accountName di kedalaman berapa pun.
        const findHead = (node: unknown, depth = 0): Record<string, unknown> | null => {
          if (!node || typeof node !== 'object' || depth > 12) return null
          const o = node as Record<string, unknown>
          if ('accountName' in o) return o
          for (const v of Object.values(o)) {
            const r = findHead(v, depth + 1)
            if (r) return r
          }
          return null
        }
        const head = findHead(res?.data?.actions)
        const name = text(head?.accountName)
        if (name) {
          return (accountCache = { name, handle: text(head?.channelHandle), photo: photoOf(head?.accountPhoto) })
        }
        // Menu tanpa header: ambil channel milik akun dari tautan "Your channel", lalu baca nama + foto dari halaman channel.
        const links: Array<Record<string, unknown>> = []
        const collect = (node: unknown, depth = 0): void => {
          if (!node || typeof node !== 'object' || depth > 14) return
          const o = node as Record<string, unknown>
          if (o.compactLinkRenderer) links.push(o.compactLinkRenderer as Record<string, unknown>)
          for (const v of Object.values(o)) collect(v, depth + 1)
        }
        collect(res?.data?.actions)
        const titleOf = (l: Record<string, unknown>): string => text((l.title as { runs?: Array<{ text?: string }> } | undefined)?.runs?.[0]) ?? ''
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mine: any = links.find((l: any) => {
          const be = l?.navigationEndpoint?.browseEndpoint
          return typeof be?.browseId === 'string' && be.browseId.startsWith('UC') && (/channel/i.test(titleOf(l)) || l?.icon?.iconType === 'ACCOUNT_BOX')
        })
        const channelId: string | undefined = mine?.navigationEndpoint?.browseEndpoint?.browseId
        if (channelId) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const ch: any = await yt.actions.execute('/browse', { browseId: channelId, client: 'WEB' })
          const meta = ch?.data?.metadata?.channelMetadataRenderer
          const cname = text(meta?.title)
          if (cname) {
            const canon: unknown = mine?.navigationEndpoint?.browseEndpoint?.canonicalBaseUrl
            const url: unknown = meta?.vanityChannelUrl
            const hm = /@[^/?#]+/.exec(typeof canon === 'string' ? canon : typeof url === 'string' ? url : '')
            return (accountCache = { name: cname, handle: hm?.[0], photo: photoOf(meta?.avatar) })
          }
        }
        console.warn(`[auth] menu akun (${client}) tanpa nama. Tautan:`, links.map(titleOf).join(' | '))
      } catch (e) {
        console.warn(`[auth] menu akun (${client}) gagal:`, e instanceof Error ? e.message : e)
      }
    }
    return (accountCache = null)
  } catch (e) {
    console.warn('[auth] info akun gagal:', e instanceof Error ? e.message : e)
    return null // jangan di-cache: coba lagi nanti
  }
}

/** Buang klien Innertube (mis. setelah login/logout) agar dibuat ulang dengan cookie yang baru. */
export function resetClient(): void {
  ytPromise = null
  authPromise = null
  accountCache = undefined
}

/* ------------------------------------------------------------------ */
/* Helper pemetaan                                                     */
/* ------------------------------------------------------------------ */

/** Lagu bertanda explicit (badge "E") menurut data YouTube Music. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isExplicit(item: any): boolean {
  if (item?.is_explicit === true) return true
  const badges: unknown[] = Array.isArray(item?.badges) ? item.badges : []
  return badges.some((b) => /EXPLICIT/i.test(String((b as { icon_type?: unknown })?.icon_type ?? '')))
}

/** Mengubah string / objek Text youtubei.js / angka menjadi string biasa. */
function str(v: unknown): string {
  if (v == null) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  const text = (v as { text?: unknown }).text
  if (typeof text === 'string') return text
  const s = String(v)
  return s.startsWith('[object') ? '' : s
}

function upscale(url: string, size: number): string {
  return url.replace(/=w\d+-h\d+[^&]*$/, `=w${size}-h${size}-l90-rj`).replace(/=s\d+[^&]*$/, `=s${size}`)
}

function thumbOf(item: Yt, size = 544): string | undefined {
  const list = item?.thumbnails ?? item?.thumbnail?.contents ?? item?.thumbnail
  if (!Array.isArray(list) || list.length === 0) return undefined
  const url: string | undefined = list[list.length - 1]?.url
  return url ? upscale(url, size) : undefined
}

/** Nilai cadangan untuk item yang tidak membawa info sendiri (mis. lagu di dalam halaman album). */
interface Fallback {
  artists?: ArtistRef[]
  album?: AlbumRef
  thumbnail?: string
  year?: string
}

function mapItem(item: Yt, fb?: Fallback): SearchItem | null {
  // Beberapa item daftar lagu tidak membawa item_type; jika punya id dan durasi, anggap lagu.
  const type: string | undefined = item?.item_type ?? (item?.id && item?.duration ? 'song' : undefined)

  switch (type) {
    case 'song':
    case 'video': {
      const id = item.id ?? item.video_id
      if (!id) return null
      let artists: ArtistRef[] = (Array.isArray(item.artists) ? item.artists : [])
        .map((a: Yt) => ({ id: a?.channel_id as string | undefined, name: str(a?.name) }))
        .filter((a: ArtistRef) => a.name)
      if (artists.length === 0 && item.author?.name) {
        artists = [{ id: item.author.channel_id, name: str(item.author.name) }]
      }
      if (artists.length === 0 && fb?.artists) artists = fb.artists

      const albumName = str(item.album?.name)
      const track: Track = {
        kind: 'track',
        id: String(id),
        title: str(item.title),
        artists,
        album: albumName ? { id: item.album?.id, name: albumName } : fb?.album,
        durationSec: typeof item.duration?.seconds === 'number' ? item.duration.seconds : undefined,
        thumbnail: thumbOf(item) ?? fb?.thumbnail,
        year: fb?.year,
        explicit: isExplicit(item) || undefined
      }
      if (track.explicit && getAppSettings().hideExplicit) return null
      return track
    }
    case 'album': {
      if (!item.id) return null
      // subtitle carousel biasanya "Album • Artis • 2020"
      const parts = str(item.subtitle)
        .split('•')
        .map((p) => p.trim())
        .filter(Boolean)
      const album: Album = {
        kind: 'album',
        id: String(item.id),
        title: str(item.title ?? item.name),
        artist: str(item.author?.name ?? item.artists?.[0]?.name) || parts[1] || undefined,
        year: item.year ? String(item.year) : parts.find((p) => /^\d{4}$/.test(p)),
        thumbnail: thumbOf(item)
      }
      return album
    }
    case 'artist': {
      if (!item.id) return null
      const artist: Artist = {
        kind: 'artist',
        id: String(item.id),
        name: str(item.name ?? item.title),
        subtitle: str(item.subscribers ?? item.subtitle) || undefined,
        thumbnail: thumbOf(item)
      }
      return artist
    }
    case 'playlist': {
      if (!item.id) return null
      const playlist: Playlist = {
        kind: 'playlist',
        id: String(item.id),
        title: str(item.title ?? item.name),
        author: str(item.author?.name) || undefined,
        itemCount: str(item.item_count ?? item.subtitle) || undefined,
        thumbnail: thumbOf(item)
      }
      return playlist
    }
    default:
      return null
  }
}

function mapMany(raw: unknown, fb?: Fallback): SearchItem[] {
  if (!Array.isArray(raw)) return []
  return raw.map((r) => mapItem(r, fb)).filter((x): x is SearchItem => x !== null)
}

function onlyTracks(items: SearchItem[]): Track[] {
  return items.filter((i): i is Track => i.kind === 'track')
}

/** Mengubah daftar rak (carousel/shelf) youtubei.js menjadi Section[]; rak tanpa item yang dikenali dibuang. */
function parseShelves(shelves: unknown, fb?: Fallback): Section[] {
  if (!Array.isArray(shelves)) return []
  const out: Section[] = []
  for (const shelf of shelves as Yt[]) {
    const title = str(shelf?.header?.title ?? shelf?.title)
    const items = mapMany(shelf?.contents, fb)
    if (items.length > 0) out.push({ title, items })
  }
  return out
}

/* ------------------------------------------------------------------ */
/* Pencarian & saran                                                   */
/* ------------------------------------------------------------------ */

const KIND_FOR_TYPE: Record<SearchType, SearchItem['kind']> = {
  song: 'track',
  album: 'album',
  artist: 'artist',
  playlist: 'playlist'
}

export async function search(query: string, type: SearchType): Promise<SearchItem[]> {
  const yt = await getYt()
  const res = await yt.music.search(query, { type })

  const shelves: Yt[] = Array.isArray(res?.contents) ? res.contents : []
  let raw: Yt[] = shelves.flatMap((s) => (Array.isArray(s?.contents) ? s.contents : []))
  if (raw.length === 0) {
    // fallback untuk versi yang menyediakan accessor per-tipe
    const alt = type === 'song' ? res?.songs : type === 'album' ? res?.albums : type === 'artist' ? res?.artists : res?.playlists
    raw = Array.isArray(alt?.contents) ? alt.contents : []
  }

  const wanted = KIND_FOR_TYPE[type]
  const seen = new Set<string>()
  const out: SearchItem[] = []
  for (const r of raw) {
    const mapped = mapItem(r)
    if (!mapped || mapped.kind !== wanted || seen.has(mapped.id)) continue
    seen.add(mapped.id)
    out.push(mapped)
  }
  return out
}

export async function suggest(query: string): Promise<string[]> {
  const yt = await getYt()
  const sections: Yt[] = (await yt.music.getSearchSuggestions(query)) ?? []
  const out: string[] = []
  for (const section of sections) {
    for (const c of section?.contents ?? []) {
      const text: string | undefined = c?.suggestion?.toString?.() ?? c?.suggestion?.text
      if (text && !out.includes(text)) out.push(text)
    }
  }
  return out.slice(0, 8)
}

/* ------------------------------------------------------------------ */
/* Browse: Home, Explore, Artis, Album, Playlist                       */
/* ------------------------------------------------------------------ */

export async function getHome(): Promise<Section[]> {
  const read = async (yt: Yt): Promise<Section[]> => {
    const feed = await yt.music.getHomeFeed()
    return parseShelves(feed?.sections ?? feed?.contents?.contents)
  }
  // Beranda pribadi hanya bila login dan hasilnya tidak kosong; selain itu beranda umum.
  try {
    const authed = await getAuthedYt()
    if (authed) {
      const personal = await read(authed)
      if (personal.length > 0) return personal
    }
  } catch (e) {
    console.warn('[home] beranda pribadi gagal, memakai beranda umum:', e instanceof Error ? e.message : e)
  }
  return read(await getYt())
}

export async function getExplore(): Promise<Section[]> {
  const yt = await getYt()
  const explore = await yt.music.getExplore()
  return parseShelves(explore?.sections)
}

export async function getAlbum(id: string): Promise<DetailPage> {
  const yt = await getYt()
  const album = await yt.music.getAlbum(id)
  const h = album?.header
  const title = str(h?.title)
  const thumbnail = thumbOf(h)

  const artistName = str(h?.author?.name ?? h?.strapline_text_one)
  const artistId: string | undefined =
    h?.author?.channel_id ?? h?.strapline_text_one?.endpoint?.payload?.browseId ?? undefined
  const artists: ArtistRef[] = artistName ? [{ id: artistId, name: artistName }] : []

  const year = /\b(?:19|20)\d{2}\b/.exec(`${str(h?.subtitle)} ${str(h?.second_subtitle)}`)?.[0]
  const tracks = onlyTracks(mapMany(album?.contents, { artists, album: { id, name: title }, thumbnail, year }))
  const subtitle = [artistName, str(h?.subtitle), str(h?.second_subtitle)].filter(Boolean).join(' • ')

  return {
    kind: 'album',
    id,
    title,
    subtitle: subtitle || undefined,
    description: str(h?.description) || undefined,
    thumbnail,
    artistId,
    tracks,
    sections: []
  }
}

export async function getPlaylistPage(id: string): Promise<DetailPage> {
  const yt = await getYt()
  const pl = await yt.music.getPlaylist(id)
  const h = pl?.header
  const thumbnail = thumbOf(h)
  const tracks = onlyTracks(mapMany(pl?.items ?? pl?.contents, { thumbnail }))
  const subtitle = [str(h?.subtitle), str(h?.second_subtitle)].filter(Boolean).join(' • ')

  return {
    kind: 'playlist',
    id,
    title: str(h?.title),
    subtitle: subtitle || undefined,
    description: str(h?.description) || undefined,
    thumbnail,
    tracks,
    sections: []
  }
}

/** Lagu dari playlist "Mix"/radio lewat endpoint /next (hanya satu halaman: ~25–50 lagu, itulah isi mix saat ini). */
async function getMixTracks(yt: Yt, id: string, videoId?: string): Promise<Track[]> {
  const res = await yt.actions.execute('/next', {
    playlistId: id,
    ...(videoId ? { videoId } : {}),
    enablePersistentPlaylistPanel: true,
    isAudioOnly: true,
    client: 'YTMUSIC'
  })
  return parseWatchNext(res?.data ?? res)
}

/** Semua lagu sebuah playlist (mengikuti continuation, maksimum `max`). Dipakai untuk impor. */
export async function getPlaylistTracks(id: string, max = 500): Promise<{ title: string; tracks: Track[] }> {
  const yt = await getYt()

  if (!isMixId(id)) {
    try {
      let page = await yt.music.getPlaylist(id)
      const title = str(page?.header?.title)
      const thumbnail = thumbOf(page?.header)
      const tracks: Track[] = onlyTracks(mapMany(page?.items ?? page?.contents, { thumbnail }))
      for (let i = 0; i < 10 && tracks.length < max && page?.has_continuation; i++) {
        try {
          page = await page.getContinuation()
        } catch {
          break // halaman berikutnya gagal: pakai yang sudah didapat
        }
        tracks.push(...onlyTracks(mapMany(page?.items ?? page?.contents, { thumbnail })))
      }
      if (tracks.length > 0) return { title, tracks: dedupe(tracks).slice(0, max) }
    } catch (e) {
      console.warn('[import] getPlaylist gagal, mencoba endpoint /next:', e instanceof Error ? e.message : e)
    }
  }

  // Mix/radio, atau playlist yang tidak bisa dibuka lewat browse
  const tracks = await getMixTracks(yt, id)
  return { title: isMixId(id) ? 'Mix' : '', tracks: dedupe(tracks).slice(0, max) }
}

/** "Radio lagu": lagu-lagu serupa dengan `videoId` (tanpa lagu itu sendiri). Dipakai untuk Mulai Radio & autoplay. */
export async function getRadio(videoId: string): Promise<Track[]> {
  const yt = await getYt()
  const tracks = await getMixTracks(yt, `RDAMVM${videoId}`, videoId)
  return dedupe(tracks).filter((t) => t.id !== videoId).slice(0, 50)
}

function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>()
  return tracks.filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
}

export async function getArtistPage(id: string): Promise<DetailPage> {
  const yt = await getYt()
  const artist = await yt.music.getArtist(id)
  const h = artist?.header
  const name = str(h?.title ?? h?.name)
  const sections = parseShelves(artist?.sections, { artists: [{ id, name }] })

  // Rak lagu pertama (semua item berupa lagu) dijadikan daftar lagu utama; sisanya tetap sebagai rak.
  const songsIdx = sections.findIndex((s) => s.items.every((i) => i.kind === 'track'))
  const tracks = songsIdx >= 0 ? onlyTracks(sections[songsIdx].items) : []
  const rest = sections.filter((_, i) => i !== songsIdx)

  return {
    kind: 'artist',
    id,
    title: name,
    subtitle: str(h?.subscribers ?? h?.subscriber_count) || undefined,
    description: str(h?.description) || undefined,
    thumbnail: thumbOf(h, 800),
    tracks,
    sections: rest
  }
}

/* ------------------------------------------------------------------ */
/* Resolusi URL audio (dengan cache + fallback yt-dlp)                 */
/* ------------------------------------------------------------------ */

interface CachedUrl {
  url: string
  expiresAt: number
}

const urlCache = new Map<string, CachedUrl>()
const inflight = new Map<string, Promise<string>>()

function expiryOf(url: string): number {
  try {
    const expire = Number(new URL(url).searchParams.get('expire'))
    if (expire > 0) return expire * 1000 - 2 * 60_000
  } catch {
    /* abaikan */
  }
  return Date.now() + 5 * 60_000
}

async function viaInnertube(videoId: string): Promise<string> {
  const yt = await getYt()
  const format: Yt = await yt.getStreamingData(videoId, { type: 'audio', quality: 'best' })
  let url: string | undefined = format?.url
  if (!url && typeof format?.decipher === 'function') {
    url = await format.decipher(yt.session.player)
  }
  if (!url) throw new AppException('UNAVAILABLE', 'No audio stream URL returned')
  return url
}

export function invalidateAudioUrl(videoId: string): void {
  urlCache.delete(videoId)
}

export async function resolveAudioUrl(videoId: string, force = false): Promise<string> {
  if (!force) {
    const hit = urlCache.get(videoId)
    if (hit && hit.expiresAt > Date.now()) return hit.url
    const pending = inflight.get(videoId)
    if (pending) return pending
  }

  const task = (async () => {
    // yt-dlp berjalan sebagai proses terpisah (tidak membebani main process), jadi dicoba lebih dulu.
    // youtubei.js hanya cadangan; jika keduanya gagal, tampilkan error dari yt-dlp (lebih informatif).
    let url: string
    try {
      url = await resolveWithYtDlp(videoId)
    } catch (ytdlpError) {
      console.warn('[youtube] yt-dlp gagal, mencoba youtubei.js:', ytdlpError instanceof Error ? ytdlpError.message : ytdlpError)
      try {
        url = await viaInnertube(videoId)
      } catch (innertubeError) {
        throw ytdlpError instanceof AppException && ytdlpError.code === 'YTDLP_MISSING' ? innertubeError : ytdlpError
      }
    }
    urlCache.set(videoId, { url, expiresAt: expiryOf(url) })
    return url
  })().finally(() => inflight.delete(videoId))

  inflight.set(videoId, task)
  return task
}
