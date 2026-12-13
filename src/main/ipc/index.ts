import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import { IPC } from '../../shared/ipc'
import type {
  AccountInfo,
  UpdateInfo,
  AppSettings,
  IntegrationsStatus,
  ImportResult,
  SessionState,
  AuthStatus,
  DetailPage,
  DownloadJob,
  DownloadSettings,
  EnqueueResult,
  LocalPlaylist,
  LocalPlaylistDetail,
  Lyrics,
  MediaCommand,
  PlayerSnapshot,
  Result,
  SearchItem,
  SearchType,
  Section,
  StreamInfo,
  Track,
  YtDlpInfo
} from '../../shared/types'
import { getAppSettings, updateAppSettings } from '../services/appSettings'
import {
  getStatus as integrationsStatus,
  lastfmDisconnect,
  lastfmFinish,
  lastfmStart,
  setIntegrations,
  setLastfmKeys,
  testListenBrainz
} from '../services/integrations'
import { getSegments, type SkipSegment } from '../services/sponsorblock'
import { applyProxy } from '../services/netProxy'
import { fetchSpotifyPlaylist, parseSpotifyPlaylistId } from '../services/spotify'
import { registerMediaKeys } from '../services/shortcuts'
import { parsePlaylistId } from '../services/playlistLink'
import { loadSession, saveSession } from '../services/session'
import * as auth from '../services/auth'
import * as db from '../services/db'
import { getLyrics } from '../services/lyrics'
import { getYtDlpInfo, updateYtDlp } from '../services/ytdlpUpdate'
import { getSnapshot, onPlayerState, sendCommand } from '../playerBridge'
import { checkForUpdate, installUpdate } from '../services/appUpdate'
import { cancelOAuth, openDevicePage, startOAuth } from '../services/oauth'
import { getMainWindow, getMiniWindow, markQuitting, setOverlayColor, showMain, toggleMini } from '../windows'
import { downloads } from '../services/downloader'
import { AppException, toAppError } from '../services/errors'
import { getLocalUrl, getProxyUrl } from '../services/streamProxy'
import * as yt from '../services/youtube'
import { VIDEO_ID, browseId, sanitizeSnapshot, jobId, playlistName, positiveInt, sanitizeTrack, sanitizeTracks } from './validate'

const SEARCH_TYPES = new Set<string>(['song', 'album', 'artist', 'playlist'])

async function wrap<T>(fn: () => Promise<T> | T): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    console.error('[ipc]', e)
    return { ok: false, error: toAppError(e) }
  }
}

function validQuery(q: unknown): string {
  if (typeof q !== 'string' || !q.trim() || q.length > 200) {
    throw new AppException('INVALID_INPUT', 'Invalid query')
  }
  return q.trim()
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  /* ----------------------------- YouTube ----------------------------- */
  ipcMain.handle(IPC.SEARCH, (_e, query: unknown, type: unknown): Promise<Result<SearchItem[]>> =>
    wrap(async () => {
      const q = validQuery(query)
      if (typeof type !== 'string' || !SEARCH_TYPES.has(type)) {
        throw new AppException('INVALID_INPUT', 'Invalid search type')
      }
      return yt.search(q, type as SearchType)
    })
  )

  ipcMain.handle(IPC.SUGGEST, (_e, query: unknown): Promise<Result<string[]>> =>
    wrap(() => yt.suggest(validQuery(query)))
  )

  ipcMain.handle(IPC.STREAM, (_e, videoId: unknown, force: unknown): Promise<Result<StreamInfo>> =>
    wrap(async () => {
      if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) {
        throw new AppException('INVALID_INPUT', 'Invalid video id')
      }
      // Lagu yang sudah diunduh diputar dari disk (cepat, dan jalan tanpa internet).
      const local = downloads.localJobFor(videoId)
      if (local) return { url: getLocalUrl(local) }

      // Resolve dulu supaya error (region/offline/dll) muncul di UI, bukan sebagai error <audio> yang samar.
      await yt.resolveAudioUrl(videoId, force === true)
      return { url: getProxyUrl(videoId) }
    })
  )

  ipcMain.handle(IPC.HOME, (): Promise<Result<Section[]>> => wrap(() => yt.getHome()))
  ipcMain.handle(IPC.EXPLORE, (): Promise<Result<Section[]>> => wrap(() => yt.getExplore()))
  ipcMain.handle(IPC.ARTIST, (_e, id: unknown): Promise<Result<DetailPage>> => wrap(() => yt.getArtistPage(browseId(id))))
  ipcMain.handle(IPC.ALBUM, (_e, id: unknown): Promise<Result<DetailPage>> => wrap(() => yt.getAlbum(browseId(id))))
  ipcMain.handle(IPC.PLAYLIST, (_e, id: unknown): Promise<Result<DetailPage>> =>
    wrap(() => yt.getPlaylistPage(browseId(id)))
  )

  /* ----------------------- Library (SQLite lokal) ----------------------- */
  ipcMain.handle(IPC.FAV_LIST, (): Promise<Result<Track[]>> => wrap(() => db.listFavorites()))

  ipcMain.handle(IPC.FAV_TOGGLE, (_e, track: unknown): Promise<Result<boolean>> =>
    wrap(() => db.toggleFavorite(sanitizeTrack(track)))
  )

  ipcMain.handle(IPC.PL_LIST, (): Promise<Result<LocalPlaylist[]>> => wrap(() => db.listPlaylists()))

  ipcMain.handle(IPC.PL_CREATE, (_e, name: unknown): Promise<Result<LocalPlaylist>> =>
    wrap(() => db.createPlaylist(playlistName(name)))
  )

  ipcMain.handle(IPC.PL_RENAME, (_e, id: unknown, name: unknown): Promise<Result<null>> =>
    wrap(() => {
      db.renamePlaylist(positiveInt(id), playlistName(name))
      return null
    })
  )

  ipcMain.handle(IPC.PL_DELETE, (_e, id: unknown): Promise<Result<null>> =>
    wrap(() => {
      db.deletePlaylist(positiveInt(id))
      return null
    })
  )

  ipcMain.handle(IPC.PL_GET, (_e, id: unknown): Promise<Result<LocalPlaylistDetail>> =>
    wrap(() => db.getPlaylist(positiveInt(id)))
  )

  ipcMain.handle(IPC.PL_ADD, (_e, id: unknown, tracks: unknown): Promise<Result<number>> =>
    wrap(() => db.addToPlaylist(positiveInt(id), sanitizeTracks(tracks)))
  )

  ipcMain.handle(IPC.PL_REMOVE, (_e, id: unknown, trackId: unknown): Promise<Result<null>> =>
    wrap(() => {
      if (typeof trackId !== 'string' || !VIDEO_ID.test(trackId)) {
        throw new AppException('INVALID_INPUT', 'Invalid track id')
      }
      db.removeFromPlaylist(positiveInt(id), trackId)
      return null
    })
  )

  /* ------------------------------ Download ------------------------------ */
  ipcMain.handle(IPC.DL_LIST, (): Promise<Result<DownloadJob[]>> => wrap(() => downloads.list()))

  ipcMain.handle(IPC.DL_ENQUEUE, (_e, tracks: unknown): Promise<Result<EnqueueResult>> =>
    wrap(() => downloads.enqueue(sanitizeTracks(tracks)))
  )

  const simple = (channel: string, fn: (id: string) => void): void => {
    ipcMain.handle(channel, (_e, id: unknown): Promise<Result<null>> =>
      wrap(() => {
        fn(jobId(id))
        return null
      })
    )
  }
  simple(IPC.DL_PAUSE, (id) => downloads.pause(id))
  simple(IPC.DL_RESUME, (id) => downloads.resume(id))
  simple(IPC.DL_CANCEL, (id) => downloads.cancel(id))
  simple(IPC.DL_RETRY, (id) => downloads.retry(id))
  simple(IPC.DL_REMOVE, (id) => downloads.remove(id))

  const bulk = (channel: string, fn: () => void): void => {
    ipcMain.handle(channel, (): Promise<Result<null>> =>
      wrap(() => {
        fn()
        return null
      })
    )
  }
  bulk(IPC.DL_PAUSE_ALL, () => downloads.pauseAll())
  bulk(IPC.DL_RESUME_ALL, () => downloads.resumeAll())
  bulk(IPC.DL_CLEAR_FINISHED, () => downloads.clearFinished())

  ipcMain.handle(IPC.DL_SETTINGS_GET, (): Promise<Result<DownloadSettings>> => wrap(() => downloads.getSettings()))
  ipcMain.handle(IPC.DL_SETTINGS_SET, (_e, patch: unknown): Promise<Result<DownloadSettings>> =>
    wrap(() => downloads.setSettings(patch))
  )

  ipcMain.handle(IPC.DL_PICK_DIR, (): Promise<Result<string | null>> =>
    wrap(async () => {
      const options = { properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'> }
      const win = getWindow()
      const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
      return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
    })
  )

  ipcMain.handle(IPC.DL_SHOW_FILE, (_e, id: unknown): Promise<Result<null>> =>
    wrap(() => {
      // Path berasal dari catatan job di main process, bukan dari renderer.
      const file = downloads.filePathOf(jobId(id))
      if (!file) throw new AppException('UNAVAILABLE', 'File not found')
      shell.showItemInFolder(file)
      return null
    })
  )

  ipcMain.handle(IPC.DL_OPEN_DIR, (): Promise<Result<null>> =>
    wrap(async () => {
      const dir = downloads.getSettings().directory
      mkdirSync(dir, { recursive: true })
      const err = await shell.openPath(dir)
      if (err) throw new AppException('DISK_ERROR', err)
      return null
    })
  )

  /* ------------------- Pengaturan aplikasi, mini player ------------------- */
  ipcMain.handle(IPC.APP_SETTINGS_GET, (): Promise<Result<AppSettings>> => wrap(() => getAppSettings()))
  ipcMain.handle(IPC.APP_SETTINGS_SET, (_e, patch: unknown): Promise<Result<AppSettings>> =>
    wrap(async () => {
      const before = getAppSettings()
      const next = updateAppSettings(patch)
      if (next.proxy !== before.proxy) {
        await applyProxy()
        yt.resetClient() // klien YouTube dibuat ulang agar memakai (atau berhenti memakai) proxy
      }
      if (JSON.stringify(next.shortcuts) !== JSON.stringify(before.shortcuts)) registerMediaKeys()
      return next
    })
  )

  // Renderer utama -> main (satu arah, tanpa balasan).
  ipcMain.on(IPC.PLAYER_STATE, (e, snap: unknown) => {
    if (e.sender !== getWindow()?.webContents) return // hanya jendela utama yang boleh melaporkan status
    try {
      onPlayerState(sanitizeSnapshot(snap))
    } catch {
      /* abaikan payload tidak valid */
    }
  })

  ipcMain.handle(IPC.MINI_TOGGLE, (): Promise<Result<null>> =>
    wrap(() => {
      toggleMini()
      return null
    })
  )
  ipcMain.handle(IPC.APP_SHOW, (): Promise<Result<null>> =>
    wrap(() => {
      showMain()
      return null
    })
  )
  // Perintah dari mini player -> diteruskan ke renderer utama; juga permintaan snapshot awal.
  ipcMain.handle(IPC.MINI_COMMAND, (e, cmd: unknown): Promise<Result<PlayerSnapshot | null>> =>
    wrap(() => {
      if (e.sender !== getMiniWindow()?.webContents) throw new AppException('INVALID_INPUT', 'Not allowed')
      if (cmd === 'sync') return getSnapshot()
      if (cmd === 'toggle' || cmd === 'next' || cmd === 'prev' || cmd === 'stop' || cmd === 'fav' || cmd === 'mute') sendCommand(cmd as MediaCommand)
      else if (cmd === 'expand') showMain()
      else throw new AppException('INVALID_INPUT', 'Invalid command')
      return null
    })
  )

  /* ------------------------------- Lirik ------------------------------- */
  ipcMain.handle(IPC.LYRICS_GET, (_e, track: unknown): Promise<Result<Lyrics>> =>
    wrap(() => getLyrics(sanitizeTrack(track)))
  )

  /* ---------------------------- Login opsional ---------------------------- */
  ipcMain.handle(IPC.AUTH_STATUS, (): Promise<Result<AuthStatus>> => wrap(() => auth.authStatus()))
  ipcMain.handle(IPC.AUTH_LOGIN, (): Promise<Result<AuthStatus>> =>
    wrap(async () => {
      const status = await auth.loginEmbedded(getWindow())
      yt.resetClient()
      return status
    })
  )
  ipcMain.handle(IPC.AUTH_OAUTH_START, (): Promise<Result<AuthStatus>> =>
    wrap(async () => {
      await startOAuth((c) => getWindow()?.webContents.send(IPC.AUTH_OAUTH_CODE, c))
      yt.resetClient()
      return auth.authStatus()
    })
  )
  ipcMain.handle(IPC.AUTH_OAUTH_CANCEL, (): Result<null> => {
    cancelOAuth()
    return { ok: true, data: null }
  })
  ipcMain.handle(IPC.AUTH_OAUTH_OPEN, (): Result<null> => {
    openDevicePage()
    return { ok: true, data: null }
  })
  ipcMain.handle(IPC.AUTH_ACCOUNT, (): Promise<Result<AccountInfo | null>> => wrap(() => yt.getAccountInfo()))
  ipcMain.handle(IPC.AUTH_IMPORT_BROWSER, (_e, browser: unknown): Promise<Result<AuthStatus>> =>
    wrap(async () => {
      const status = await auth.importFromBrowser(browser)
      yt.resetClient()
      return status
    })
  )
  ipcMain.on(IPC.WINDOW_OVERLAY, (e, rgb: unknown) => {
    if (e.sender === getMainWindow()?.webContents && typeof rgb === 'string') setOverlayColor(rgb)
  })
  ipcMain.handle(IPC.AUTH_IMPORT, (): Promise<Result<AuthStatus>> =>
    wrap(async () => {
      const status = await auth.importCookies(getWindow())
      yt.resetClient()
      return status
    })
  )
  ipcMain.handle(IPC.UPDATE_CHECK, (): Promise<Result<UpdateInfo>> => wrap(() => checkForUpdate()))
  ipcMain.handle(IPC.UPDATE_INSTALL, (): Promise<Result<null>> =>
    wrap(async () => {
      await installUpdate(
        (p) => getMainWindow()?.webContents.send(IPC.UPDATE_PROGRESS, p),
        () => markQuitting()
      )
      return null
    })
  )
  ipcMain.handle(IPC.AUTH_LOGOUT, (): Promise<Result<AuthStatus>> =>
    wrap(async () => {
      await auth.logout()
      yt.resetClient()
      return { loggedIn: false }
    })
  )

  /* -------------------------------- yt-dlp -------------------------------- */
  ipcMain.handle(IPC.YTDLP_INFO, (): Promise<Result<YtDlpInfo>> => wrap(() => getYtDlpInfo()))
  ipcMain.handle(IPC.YTDLP_UPDATE, (): Promise<Result<YtDlpInfo>> => wrap(() => updateYtDlp()))

  ipcMain.handle(IPC.INTEG_GET, (): Promise<Result<IntegrationsStatus>> => wrap(() => integrationsStatus()))
  ipcMain.handle(IPC.INTEG_SET, (_e, patch: unknown): Promise<Result<IntegrationsStatus>> => wrap(() => setIntegrations(patch)))
  ipcMain.handle(IPC.INTEG_LFM_KEYS, (_e, key: unknown, secret: unknown): Promise<Result<IntegrationsStatus>> => wrap(() => setLastfmKeys(key, secret)))
  ipcMain.handle(IPC.INTEG_LFM_START, (): Promise<Result<IntegrationsStatus>> => wrap(() => lastfmStart()))
  ipcMain.handle(IPC.INTEG_LFM_FINISH, (): Promise<Result<IntegrationsStatus>> => wrap(() => lastfmFinish()))
  ipcMain.handle(IPC.INTEG_LFM_OFF, (): Promise<Result<IntegrationsStatus>> => wrap(() => lastfmDisconnect()))
  ipcMain.handle(IPC.SB_SEGMENTS, (_e, videoId: unknown): Promise<Result<SkipSegment[]>> =>
    wrap(async () => (getAppSettings().sponsorBlock && typeof videoId === 'string' ? getSegments(videoId) : []))
  )
  ipcMain.handle(IPC.INTEG_LB_TEST, (): Promise<Result<string>> => wrap(() => testListenBrainz()))

  ipcMain.handle(IPC.RADIO, (_e, videoId: unknown): Promise<Result<Track[]>> =>
    wrap(async () => {
      if (typeof videoId !== 'string' || !VIDEO_ID.test(videoId)) throw new AppException('INVALID_INPUT', 'Invalid video id')
      return yt.getRadio(videoId)
    })
  )

  /* ------------------------ Riwayat, impor, sesi ------------------------ */
  ipcMain.handle(IPC.HIST_LIST, (): Promise<Result<Track[]>> => wrap(() => db.listHistory()))
  ipcMain.handle(IPC.HIST_ADD, (_e, track: unknown): Promise<Result<null>> =>
    wrap(() => {
      db.addHistory(sanitizeTrack(track))
      return null
    })
  )
  ipcMain.handle(IPC.HIST_CLEAR, (): Promise<Result<null>> =>
    wrap(() => {
      db.clearHistory()
      return null
    })
  )

  ipcMain.handle(IPC.PL_IMPORT, (_e, link: unknown): Promise<Result<ImportResult>> =>
    wrap(async () => {
      if (typeof link !== 'string') throw new AppException('INVALID_INPUT', 'Invalid link')
      const spotifyId = parseSpotifyPlaylistId(link)
      if (spotifyId) {
        // Spotify -> cocokkan tiap lagu ke YouTube Music (pencarian "artis judul", hasil lagu pertama).
        const sp = await fetchSpotifyPlaylist(spotifyId)
        const found: Track[] = new Array(sp.tracks.length)
        let next = 0
        const worker = async (): Promise<void> => {
          while (next < sp.tracks.length) {
            const i = next++
            try {
              const items = await yt.search(`${sp.tracks[i].artist} ${sp.tracks[i].title}`.trim(), 'song')
              const hit = items.find((x) => x.kind === 'track')
              if (hit && hit.kind === 'track') found[i] = hit
            } catch {
              /* lagu ini dilewati */
            }
          }
        }
        await Promise.all([worker(), worker(), worker(), worker()])
        const tracks = found.filter(Boolean)
        if (tracks.length === 0) throw new AppException('UNAVAILABLE', 'No matches on YouTube Music')
        const playlist = db.createPlaylist(sp.name)
        const count = db.addToPlaylist(playlist.id, tracks)
        return { playlist: { ...playlist, count }, count }
      }
      const id = parsePlaylistId(link)
      if (!id) throw new AppException('INVALID_INPUT', 'Not a YouTube playlist link')
      const { title, tracks } = await yt.getPlaylistTracks(id)
      if (tracks.length === 0) throw new AppException('UNAVAILABLE', 'Playlist is empty or unavailable')
      const name = (title === 'Mix' ? `Mix – ${tracks[0].title}` : title || 'Imported playlist').trim().slice(0, 80)
      const playlist = db.createPlaylist(name)
      const count = db.addToPlaylist(playlist.id, tracks)
      return { playlist: { ...playlist, count }, count }
    })
  )

  ipcMain.on(IPC.SESSION_SAVE, (e, raw: unknown) => {
    if (e.sender !== getWindow()?.webContents) return
    try {
      const r = raw as Partial<SessionState>
      const queue = sanitizeTracks(r.queue, 200)
      const index = typeof r.index === 'number' && r.index >= 0 && r.index < queue.length ? Math.floor(r.index) : 0
      const position = typeof r.position === 'number' && r.position >= 0 && r.position < 86400 ? r.position : 0
      saveSession({ queue, index, position })
    } catch {
      /* payload tidak valid: abaikan */
    }
  })
  ipcMain.handle(IPC.SESSION_LOAD, (): Promise<Result<SessionState | null>> => wrap(() => loadSession()))

  ipcMain.handle(IPC.APP_RELAUNCH, (): Promise<Result<null>> =>
    wrap(() => {
      markQuitting()
      app.relaunch()
      app.quit()
      return null
    })
  )
}
