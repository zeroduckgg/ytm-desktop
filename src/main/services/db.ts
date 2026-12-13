import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type BetterSqlite3 from 'better-sqlite3'
import type { DownloadJob, LocalPlaylist, LocalPlaylistDetail, Track } from '../../shared/types'
import { AppException } from './errors'

/**
 * SQLite (better-sqlite3) untuk Favorit dan playlist lokal.
 * Modul native dimuat lazy: jika gagal dimuat (mis. belum di-rebuild untuk Electron),
 * aplikasi tetap jalan dan hanya fitur library yang menampilkan error ramah (DB_ERROR).
 */

let db: BetterSqlite3.Database | null = null

function open(): BetterSqlite3.Database {
  if (db) return db
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Ctor = require('better-sqlite3') as typeof BetterSqlite3
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    const conn = new Ctor(join(dir, 'library.db'))
    conn.pragma('journal_mode = WAL')
    conn.pragma('foreign_keys = ON')
    conn.exec(`
      CREATE TABLE IF NOT EXISTS favorites (
        track_id TEXT PRIMARY KEY,
        data     TEXT NOT NULL,
        added_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS playlists (
        id         INTEGER PRIMARY KEY AUTOINCREMENT,
        name       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS playlist_items (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
        track_id    TEXT NOT NULL,
        data        TEXT NOT NULL,
        added_at    INTEGER NOT NULL,
        UNIQUE (playlist_id, track_id)
      );
      CREATE TABLE IF NOT EXISTS downloads (
        id         TEXT PRIMARY KEY,
        track_id   TEXT NOT NULL,
        status     TEXT NOT NULL,
        data       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_downloads_track ON downloads(track_id);
      CREATE TABLE IF NOT EXISTS history (
        track_id  TEXT PRIMARY KEY,
        data      TEXT NOT NULL,
        played_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_history_played ON history(played_at DESC);
    `)
    db = conn
    return conn
  } catch (e) {
    throw new AppException('DB_ERROR', `Database tidak tersedia: ${e instanceof Error ? e.message : String(e)}`)
  }
}

export function closeDb(): void {
  try {
    db?.close()
  } catch {
    /* abaikan */
  }
  db = null
}

const parseTrack = (json: string): Track => JSON.parse(json) as Track

/* ------------------------------ Favorit ------------------------------ */

export function listFavorites(): Track[] {
  const rows = open().prepare('SELECT data FROM favorites ORDER BY added_at DESC').all() as Array<{ data: string }>
  return rows.map((r) => parseTrack(r.data))
}

/** Mengembalikan status baru (true = sekarang favorit). */
export function toggleFavorite(track: Track): boolean {
  const conn = open()
  const exists = conn.prepare('SELECT 1 FROM favorites WHERE track_id = ?').get(track.id)
  if (exists) {
    conn.prepare('DELETE FROM favorites WHERE track_id = ?').run(track.id)
    return false
  }
  conn.prepare('INSERT INTO favorites (track_id, data, added_at) VALUES (?, ?, ?)').run(
    track.id,
    JSON.stringify(track),
    Date.now()
  )
  return true
}

/* --------------------------- Playlist lokal --------------------------- */

function cleanName(name: string): string {
  const n = name.trim()
  if (!n || n.length > 80) throw new AppException('INVALID_INPUT', 'Invalid playlist name')
  return n
}

export function listPlaylists(): LocalPlaylist[] {
  const rows = open()
    .prepare(
      `SELECT p.id, p.name, p.created_at AS createdAt, COUNT(i.id) AS count,
              (SELECT data FROM playlist_items WHERE playlist_id = p.id ORDER BY id LIMIT 1) AS firstData
       FROM playlists p
       LEFT JOIN playlist_items i ON i.playlist_id = p.id
       GROUP BY p.id
       ORDER BY p.created_at DESC`
    )
    .all() as Array<{ id: number; name: string; createdAt: number; count: number; firstData: string | null }>

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: r.createdAt,
    count: r.count,
    cover: r.firstData ? parseTrack(r.firstData).thumbnail : undefined
  }))
}

export function createPlaylist(name: string): LocalPlaylist {
  const clean = cleanName(name)
  const createdAt = Date.now()
  const info = open().prepare('INSERT INTO playlists (name, created_at) VALUES (?, ?)').run(clean, createdAt)
  return { id: Number(info.lastInsertRowid), name: clean, createdAt, count: 0 }
}

export function renamePlaylist(id: number, name: string): void {
  open().prepare('UPDATE playlists SET name = ? WHERE id = ?').run(cleanName(name), id)
}

export function deletePlaylist(id: number): void {
  open().prepare('DELETE FROM playlists WHERE id = ?').run(id) // item ikut terhapus (ON DELETE CASCADE)
}

export function getPlaylist(id: number): LocalPlaylistDetail {
  const conn = open()
  const pl = conn.prepare('SELECT id, name FROM playlists WHERE id = ?').get(id) as { id: number; name: string } | undefined
  if (!pl) throw new AppException('UNAVAILABLE', 'Playlist not found')
  const rows = conn
    .prepare('SELECT data FROM playlist_items WHERE playlist_id = ? ORDER BY id')
    .all(id) as Array<{ data: string }>
  return { id: pl.id, name: pl.name, tracks: rows.map((r) => parseTrack(r.data)) }
}

/** Mengembalikan jumlah lagu yang benar-benar ditambahkan (duplikat dilewati). */
export function addToPlaylist(id: number, tracks: Track[]): number {
  const conn = open()
  if (!conn.prepare('SELECT 1 FROM playlists WHERE id = ?').get(id)) {
    throw new AppException('UNAVAILABLE', 'Playlist not found')
  }
  const insert = conn.prepare(
    'INSERT OR IGNORE INTO playlist_items (playlist_id, track_id, data, added_at) VALUES (?, ?, ?, ?)'
  )
  let added = 0
  conn.transaction(() => {
    for (const t of tracks) added += insert.run(id, t.id, JSON.stringify(t), Date.now()).changes
  })()
  return added
}

export function removeFromPlaylist(id: number, trackId: string): void {
  open().prepare('DELETE FROM playlist_items WHERE playlist_id = ? AND track_id = ?').run(id, trackId)
}

/* ------------------------------ Download ------------------------------ */

/** Menyimpan/memperbarui satu job (seluruh objek disimpan sebagai JSON; field runtime tidak ikut). */
export function saveDownload(job: DownloadJob): void {
  const { fileMissing: _ignored, ...plain } = job
  void _ignored
  open()
    .prepare(
      `INSERT INTO downloads (id, track_id, status, data, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status, data = excluded.data`
    )
    .run(job.id, job.track.id, job.status, JSON.stringify(plain), job.createdAt)
}

export function loadDownloads(): DownloadJob[] {
  const rows = open().prepare('SELECT data FROM downloads ORDER BY created_at').all() as Array<{ data: string }>
  const out: DownloadJob[] = []
  for (const r of rows) {
    try {
      out.push(JSON.parse(r.data) as DownloadJob)
    } catch {
      /* baris rusak dilewati */
    }
  }
  return out
}

export function deleteDownload(id: string): void {
  open().prepare('DELETE FROM downloads WHERE id = ?').run(id)
}

/* ------------------------------ Riwayat ------------------------------ */

const HISTORY_MAX = 300

/** Satu baris per lagu (diputar ulang = naik ke paling atas); dipangkas ke HISTORY_MAX. */
export function addHistory(track: Track): void {
  const d = open()
  d.prepare(
    'INSERT INTO history (track_id, data, played_at) VALUES (?, ?, ?) ON CONFLICT(track_id) DO UPDATE SET data = excluded.data, played_at = excluded.played_at'
  ).run(track.id, JSON.stringify(track), Date.now())
  d.prepare(
    'DELETE FROM history WHERE track_id NOT IN (SELECT track_id FROM history ORDER BY played_at DESC LIMIT ?)'
  ).run(HISTORY_MAX)
}

export function listHistory(): Track[] {
  const rows = open().prepare('SELECT data FROM history ORDER BY played_at DESC LIMIT ?').all(HISTORY_MAX) as Array<{ data: string }>
  return rows.map((r) => parseTrack(r.data))
}

export function clearHistory(): void {
  open().prepare('DELETE FROM history').run()
}
