import { contextBridge, ipcRenderer } from 'electron'
import { IPC } from '../shared/ipc'
import type {
  AppSettings,
  AccountInfo,
  AuthStatus,
  OAuthCode,
  UpdateInfo,
  UpdateProgress,
  DetailPage,
  DownloadJob,
  DownloadSettings,
  ImportResult,
  IntegrationsStatus,
  SessionState,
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
  YtDlpInfo,
  Track
} from '../shared/types'

// API minimal & aman: hanya fungsi bernama yang diekspos, tidak ada akses ipcRenderer mentah.
const api = {
  // YouTube
  search: (query: string, type: SearchType): Promise<Result<SearchItem[]>> => ipcRenderer.invoke(IPC.SEARCH, query, type),
  suggest: (query: string): Promise<Result<string[]>> => ipcRenderer.invoke(IPC.SUGGEST, query),
  resolveStream: (videoId: string, force = false): Promise<Result<StreamInfo>> =>
    ipcRenderer.invoke(IPC.STREAM, videoId, force),
  home: (): Promise<Result<Section[]>> => ipcRenderer.invoke(IPC.HOME),
  explore: (): Promise<Result<Section[]>> => ipcRenderer.invoke(IPC.EXPLORE),
  artist: (id: string): Promise<Result<DetailPage>> => ipcRenderer.invoke(IPC.ARTIST, id),
  album: (id: string): Promise<Result<DetailPage>> => ipcRenderer.invoke(IPC.ALBUM, id),
  playlist: (id: string): Promise<Result<DetailPage>> => ipcRenderer.invoke(IPC.PLAYLIST, id),

  // Library lokal
  favoritesList: (): Promise<Result<Track[]>> => ipcRenderer.invoke(IPC.FAV_LIST),
  favoriteToggle: (track: Track): Promise<Result<boolean>> => ipcRenderer.invoke(IPC.FAV_TOGGLE, track),
  playlistsList: (): Promise<Result<LocalPlaylist[]>> => ipcRenderer.invoke(IPC.PL_LIST),
  playlistCreate: (name: string): Promise<Result<LocalPlaylist>> => ipcRenderer.invoke(IPC.PL_CREATE, name),
  playlistRename: (id: number, name: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.PL_RENAME, id, name),
  playlistDelete: (id: number): Promise<Result<null>> => ipcRenderer.invoke(IPC.PL_DELETE, id),
  playlistGet: (id: number): Promise<Result<LocalPlaylistDetail>> => ipcRenderer.invoke(IPC.PL_GET, id),
  playlistAdd: (id: number, tracks: Track[]): Promise<Result<number>> => ipcRenderer.invoke(IPC.PL_ADD, id, tracks),
  playlistRemove: (id: number, trackId: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.PL_REMOVE, id, trackId),

  // Download
  downloadsList: (): Promise<Result<DownloadJob[]>> => ipcRenderer.invoke(IPC.DL_LIST),
  downloadsEnqueue: (tracks: Track[]): Promise<Result<EnqueueResult>> => ipcRenderer.invoke(IPC.DL_ENQUEUE, tracks),
  downloadPause: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_PAUSE, id),
  downloadResume: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_RESUME, id),
  downloadCancel: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_CANCEL, id),
  downloadRetry: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_RETRY, id),
  downloadRemove: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_REMOVE, id),
  downloadsPauseAll: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_PAUSE_ALL),
  downloadsResumeAll: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_RESUME_ALL),
  downloadsClearFinished: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_CLEAR_FINISHED),
  downloadSettingsGet: (): Promise<Result<DownloadSettings>> => ipcRenderer.invoke(IPC.DL_SETTINGS_GET),
  downloadSettingsSet: (patch: Partial<DownloadSettings>): Promise<Result<DownloadSettings>> =>
    ipcRenderer.invoke(IPC.DL_SETTINGS_SET, patch),
  downloadPickDir: (): Promise<Result<string | null>> => ipcRenderer.invoke(IPC.DL_PICK_DIR),
  downloadShowFile: (id: string): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_SHOW_FILE, id),
  downloadOpenDir: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.DL_OPEN_DIR),

  onDownloadUpdate: (callback: (job: DownloadJob) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, job: DownloadJob): void => callback(job)
    ipcRenderer.on(IPC.DL_UPDATE, handler)
    return () => ipcRenderer.removeListener(IPC.DL_UPDATE, handler)
  },
  onDownloadRemoved: (callback: (id: string) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, id: string): void => callback(id)
    ipcRenderer.on(IPC.DL_REMOVED, handler)
    return () => ipcRenderer.removeListener(IPC.DL_REMOVED, handler)
  },

  // Pengaturan, mini player, lirik, login, yt-dlp
  appSettingsGet: (): Promise<Result<AppSettings>> => ipcRenderer.invoke(IPC.APP_SETTINGS_GET),
  appSettingsSet: (patch: Partial<AppSettings>): Promise<Result<AppSettings>> =>
    ipcRenderer.invoke(IPC.APP_SETTINGS_SET, patch),
  sendPlayerState: (snap: PlayerSnapshot): void => ipcRenderer.send(IPC.PLAYER_STATE, snap),
  miniToggle: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.MINI_TOGGLE),
  miniCommand: (cmd: 'toggle' | 'next' | 'prev' | 'stop' | 'fav' | 'mute' | 'expand' | 'sync'): Promise<Result<PlayerSnapshot | null>> =>
    ipcRenderer.invoke(IPC.MINI_COMMAND, cmd),
  onMiniState: (callback: (snap: PlayerSnapshot) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, snap: PlayerSnapshot): void => callback(snap)
    ipcRenderer.on(IPC.MINI_STATE, handler)
    return () => ipcRenderer.removeListener(IPC.MINI_STATE, handler)
  },
  lyricsGet: (track: Track): Promise<Result<Lyrics>> => ipcRenderer.invoke(IPC.LYRICS_GET, track),
  authStatus: (): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_STATUS),
  authLogin: (): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_LOGIN),
  authOauthStart: (): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_OAUTH_START),
  authOauthCancel: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.AUTH_OAUTH_CANCEL),
  authOauthOpen: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.AUTH_OAUTH_OPEN),
  authAccount: (): Promise<Result<AccountInfo | null>> => ipcRenderer.invoke(IPC.AUTH_ACCOUNT),
  onOauthCode: (callback: (c: OAuthCode) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, c: OAuthCode): void => callback(c)
    ipcRenderer.on(IPC.AUTH_OAUTH_CODE, listener)
    return () => ipcRenderer.removeListener(IPC.AUTH_OAUTH_CODE, listener)
  },
  authImportBrowser: (browser: string): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_IMPORT_BROWSER, browser),
  setOverlayColor: (rgb: string): void => ipcRenderer.send(IPC.WINDOW_OVERLAY, rgb),
  authImport: (): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_IMPORT),
  updateCheck: (): Promise<Result<UpdateInfo>> => ipcRenderer.invoke(IPC.UPDATE_CHECK),
  updateInstall: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.UPDATE_INSTALL),
  onUpdateProgress: (callback: (p: UpdateProgress) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, p: UpdateProgress): void => callback(p)
    ipcRenderer.on(IPC.UPDATE_PROGRESS, listener)
    return () => ipcRenderer.removeListener(IPC.UPDATE_PROGRESS, listener)
  },
  onUpdateReady: (callback: (version: string) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, v: unknown): void => {
      if (typeof v === 'string') callback(v)
    }
    ipcRenderer.on(IPC.UPDATE_READY, listener)
    return () => ipcRenderer.removeListener(IPC.UPDATE_READY, listener)
  },
  onUpdateFound: (callback: (info: UpdateInfo) => void): (() => void) => {
    const listener = (_e: Electron.IpcRendererEvent, info: UpdateInfo): void => callback(info)
    ipcRenderer.on(IPC.UPDATE_FOUND, listener)
    return () => ipcRenderer.removeListener(IPC.UPDATE_FOUND, listener)
  },
  authLogout: (): Promise<Result<AuthStatus>> => ipcRenderer.invoke(IPC.AUTH_LOGOUT),
  ytdlpInfo: (): Promise<Result<YtDlpInfo>> => ipcRenderer.invoke(IPC.YTDLP_INFO),
  ytdlpUpdate: (): Promise<Result<YtDlpInfo>> => ipcRenderer.invoke(IPC.YTDLP_UPDATE),

  lastfmKeys: (key: string, secret: string): Promise<Result<IntegrationsStatus>> => ipcRenderer.invoke(IPC.INTEG_LFM_KEYS, key, secret),
  lastfmStart: (): Promise<Result<IntegrationsStatus>> => ipcRenderer.invoke(IPC.INTEG_LFM_START),
  lastfmFinish: (): Promise<Result<IntegrationsStatus>> => ipcRenderer.invoke(IPC.INTEG_LFM_FINISH),
  lastfmOff: (): Promise<Result<IntegrationsStatus>> => ipcRenderer.invoke(IPC.INTEG_LFM_OFF),
  sbSegments: (videoId: string): Promise<Result<Array<{ start: number; end: number }>>> => ipcRenderer.invoke(IPC.SB_SEGMENTS, videoId),
  integrationsGet: (): Promise<Result<IntegrationsStatus>> => ipcRenderer.invoke(IPC.INTEG_GET),
  integrationsSet: (patch: { listenbrainzToken?: string; discordClientId?: string }): Promise<Result<IntegrationsStatus>> =>
    ipcRenderer.invoke(IPC.INTEG_SET, patch),
  listenbrainzTest: (): Promise<Result<string>> => ipcRenderer.invoke(IPC.INTEG_LB_TEST),
  radio: (videoId: string): Promise<Result<Track[]>> => ipcRenderer.invoke(IPC.RADIO, videoId),

  // Riwayat, impor playlist, sesi
  historyList: (): Promise<Result<Track[]>> => ipcRenderer.invoke(IPC.HIST_LIST),
  historyAdd: (track: Track): Promise<Result<null>> => ipcRenderer.invoke(IPC.HIST_ADD, track),
  historyClear: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.HIST_CLEAR),
  playlistImport: (link: string): Promise<Result<ImportResult>> => ipcRenderer.invoke(IPC.PL_IMPORT, link),
  sessionSave: (s: SessionState): void => ipcRenderer.send(IPC.SESSION_SAVE, s),
  sessionLoad: (): Promise<Result<SessionState | null>> => ipcRenderer.invoke(IPC.SESSION_LOAD),
  appRelaunch: (): Promise<Result<null>> => ipcRenderer.invoke(IPC.APP_RELAUNCH),

  // Event dari main
  onMediaKey: (callback: (command: MediaCommand) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, command: MediaCommand): void => callback(command)
    ipcRenderer.on(IPC.MEDIA_KEY, handler)
    return () => ipcRenderer.removeListener(IPC.MEDIA_KEY, handler)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
