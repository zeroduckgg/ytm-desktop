export type SearchType = 'song' | 'album' | 'artist' | 'playlist'

export interface ArtistRef {
  id?: string
  name: string
}

export interface AlbumRef {
  id?: string
  name: string
}

export interface Track {
  kind: 'track'
  id: string // videoId
  title: string
  artists: ArtistRef[]
  album?: AlbumRef
  durationSec?: number
  thumbnail?: string
  /** Tahun rilis (4 digit) bila diketahui; dipakai untuk tag saat download. */
  year?: string
  /** Lagu bertanda explicit. */
  explicit?: boolean
}

export interface Album {
  kind: 'album'
  id: string
  title: string
  artist?: string
  year?: string
  thumbnail?: string
}

export interface Artist {
  kind: 'artist'
  id: string
  name: string
  subtitle?: string
  thumbnail?: string
}

export interface Playlist {
  kind: 'playlist'
  id: string
  title: string
  author?: string
  itemCount?: string
  thumbnail?: string
}

export type SearchItem = Track | Album | Artist | Playlist

/** Satu rak/carousel di Home, Explore, atau halaman artis. */
export interface Section {
  title: string
  items: SearchItem[]
}

/** Halaman detail album / playlist / artis. */
export interface DetailPage {
  kind: 'album' | 'playlist' | 'artist'
  id: string
  title: string
  subtitle?: string
  description?: string
  thumbnail?: string
  artistId?: string
  tracks: Track[]
  /** Rak tambahan (khusus artis: album, single, artis serupa, dst.). */
  sections: Section[]
}

export interface LocalPlaylist {
  id: number
  name: string
  createdAt: number
  count: number
  cover?: string
}

export interface LocalPlaylistDetail {
  id: number
  name: string
  tracks: Track[]
}

export type ErrorCode =
  | 'OFFLINE'
  | 'REGION_BLOCKED'
  | 'RATE_LIMITED'
  | 'AUTH_REQUIRED'
  | 'UNAVAILABLE'
  | 'YTDLP_MISSING'
  | 'DB_ERROR'
  | 'FFMPEG_MISSING'
  | 'DISK_ERROR'
  | 'INVALID_INPUT'
  | 'UNKNOWN'

export interface AppError {
  code: ErrorCode
  message: string
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: AppError }

export interface StreamInfo {
  url: string
}

export type MediaCommand = 'toggle' | 'next' | 'prev' | 'stop' | 'fav' | 'mute'

/* ------------------------------ Download ------------------------------ */

export type DownloadFormat = 'm4a' | 'mp3' | 'opus'
export type DownloadQuality = 128 | 192 | 256 | 320
export type DownloadStatus = 'queued' | 'downloading' | 'converting' | 'paused' | 'done' | 'error'

export interface DownloadJob {
  id: string
  track: Track
  format: DownloadFormat
  quality: DownloadQuality
  status: DownloadStatus
  /** 0..1 untuk seluruh proses (unduh ≈ 0–0.85, konversi ≈ 0.85–1). */
  progress: number
  speed?: number // byte/detik
  etaSec?: number
  /** Percobaan ke-n (1-based) untuk retry otomatis. */
  attempt: number
  filePath?: string
  sizeBytes?: number
  /** True bila job selesai tetapi file-nya sudah tidak ada di disk. */
  fileMissing?: boolean
  error?: AppError
  createdAt: number
  finishedAt?: number
}

export interface DownloadSettings {
  directory: string
  format: DownloadFormat
  quality: DownloadQuality
  /** Template nama file, mis. "{artist} - {title}". "/" membuat subfolder. */
  template: string
  /** Jumlah download paralel (1–8). */
  concurrency: number
}

export interface EnqueueResult {
  added: number
  /** Dilewati karena file-nya sudah pernah diunduh (dan masih ada). */
  duplicates: number
  /** Dilewati karena sudah ada di antrean. */
  alreadyQueued: number
}

/* ------------------------------ Tahap 4 ------------------------------ */

export interface AppSettings {
  /** Notifikasi desktop saat lagu berganti (hanya jika jendela utama tidak sedang aktif). */
  notifications: boolean
  /** Mode hemat RAM: matikan akselerasi GPU & aktifkan mode perangkat low-end Chromium. Butuh restart. */
  lowMemory: boolean
  /** Sembunyikan lagu bertanda explicit dari hasil pencarian/daftar. */
  hideExplicit: boolean
  /** Lewati bagian non-musik (SponsorBlock, kategori music_offtopic). */
  sponsorBlock: boolean
  /** Unduh pembaruan di latar belakang dan pasang saat aplikasi ditutup. */
  autoUpdate: boolean
  /** Halaman yang dibuka saat aplikasi mulai. */
  startPage: 'home' | 'explore' | 'library'
  /** Proxy kustom (http://, https://, socks4://, socks5://host:port); kosong = pakai pengaturan sistem. */
  proxy: string
  /** Pintasan media global (format accelerator Electron, mis. "MediaPlayPause"). */
  shortcuts: { toggle: string; next: string; prev: string }
}

/** Ringkasan status pemutar yang dikirim renderer utama ke main (tray, mini player, notifikasi). */
export interface PlayerSnapshot {
  track: { id: string; title: string; artist: string; thumbnail?: string } | null
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error'
  position: number
  duration: number
  /** Lagu aktif ada di Favorit (untuk tombol hati di mini player). */
  fav?: boolean
  muted?: boolean
}

export interface LyricLine {
  /** detik */
  t: number
  text: string
}

export interface Lyrics {
  synced: LyricLine[] | null
  plain: string | null
  instrumental: boolean
}

export interface AuthStatus {
  loggedIn: boolean
  /** Cara masuk: kode perangkat (OAuth) atau cookie yang diimpor. */
  method?: 'oauth' | 'cookies'
}

/** Akun yang sedang dipakai, dibaca dari YouTube setelah login. */
export interface AccountInfo {
  name: string
  handle?: string
  photo?: string
}

/** Kode yang harus dimasukkan pengguna di halaman perangkat Google. */
export interface OAuthCode {
  url: string
  code: string
}

export interface YtDlpInfo {
  version: string | null
  /** true selama pemeriksaan/pembaruan berjalan */
  updating: boolean
  /** hasil pembaruan terakhir (teks singkat), jika ada */
  lastResult?: string
}

export interface ImportResult {
  playlist: LocalPlaylist
  /** jumlah lagu yang berhasil diimpor */
  count: number
}

/** Sesi pemutaran terakhir (untuk dilanjutkan saat aplikasi dibuka lagi). */
export interface SessionState {
  queue: Track[]
  index: number
  position: number
}

/** Status integrasi (token tidak pernah dikirim ke renderer). */
export interface IntegrationsStatus {
  listenbrainzConfigured: boolean
  discordClientId: string
  lastfmApiKey: string
  /** Nama pengguna Last.fm bila sudah terhubung. */
  lastfmUser: string
  /** Menunggu pengguna menyetujui akses di situs Last.fm. */
  lastfmPending: boolean
}

export interface UpdateInfo {
  /** Versi aplikasi yang sedang berjalan. */
  current: string
  /** Versi terbaru di GitHub (tanpa awalan "v"); null bila belum ada rilis. */
  latest: string | null
  available: boolean
  /** Catatan rilis (dipotong). */
  notes?: string
  /** Build portable tidak bisa memasang sendiri; pengguna diarahkan ke halaman rilis. */
  canInstall: boolean
  releaseUrl?: string
}

export interface UpdateProgress {
  state: 'downloading' | 'launching'
  /** 0..1 */
  progress: number
}
