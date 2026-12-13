import { useEffect, useState } from 'react'
import { Copy, Download, ExternalLink, FileUp, Loader2, LogIn, LogOut, RefreshCw } from 'lucide-react'
import type { AccountInfo, AppSettings, AuthStatus, IntegrationsStatus, OAuthCode, UpdateInfo, UpdateProgress, YtDlpInfo } from '@shared/types'
import { PageShell } from '../components/PageShell'
import { tr, useT } from '../store/lang'
import { ACCENTS, THEMES, useTheme, type AccentName, type ThemeName } from '../store/theme'
import { usePlayback } from '../store/playback'
import { useToast } from '../store/toast'

function Card({ title, children }: { title: string; children: React.ReactNode }): JSX.Element {
  return (
    <section className="mb-6 rounded-xl border border-line bg-surface p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }): JSX.Element {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2 text-sm">
      <span>{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-accent" />
    </label>
  )
}

/** Kartu "Pembaruan aplikasi": cek versi terbaru di GitHub Releases dan pasang. */
function UpdateCard(): JSX.Element {
  const t = useT()
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<UpdateProgress | null>(null)

  useEffect(() => window.api.onUpdateProgress(setProg), [])
  useEffect(() => window.api.onUpdateFound(setInfo), [])

  const check = async (): Promise<void> => {
    setBusy(true)
    const r = await window.api.updateCheck()
    setBusy(false)
    if (r.ok) setInfo(r.data)
    else useToast.getState().push(`${tr(`err.${r.error.code}` as never)} (${r.error.message.slice(0, 120)})`, 'error')
  }
  const install = async (): Promise<void> => {
    setProg({ state: 'downloading', progress: 0 })
    const r = await window.api.updateInstall()
    if (!r.ok) {
      setProg(null)
      useToast.getState().push(tr(`err.${r.error.code}` as never), 'error')
    }
  }

  return (
    <Card title={t('update.title')}>
      <div className="flex flex-wrap items-center gap-3">
        <button className={outline} disabled={busy} onClick={() => void check()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />} {t('update.check')}
        </button>
        {info && !info.available && (
          <span className="text-sm text-muted">
            {info.latest ? t('update.latest', { c: info.current }) : t('update.noRelease', { c: info.current })}
          </span>
        )}
      </div>
      {info?.available && (
        <div className="mt-3 text-sm">
          <p>{t('update.available', { v: info.latest ?? '', c: info.current })}</p>
          {info.notes && (
            <pre className="mt-2 max-h-32 overflow-y-auto whitespace-pre-wrap rounded-lg bg-elevated p-2 text-xs text-muted">{info.notes}</pre>
          )}
          <button className={`${outline} mt-3`} disabled={prog !== null} onClick={() => void install()}>
            <Download size={16} /> {info.canInstall ? t('update.install') : t('update.openPage')}
          </button>
          {prog && (
            <div className="mt-3">
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.round(prog.progress * 100)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted">
                {prog.state === 'launching' ? t('update.launching') : `${Math.round(prog.progress * 100)}%`}
              </p>
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-muted">{t('update.hint')}</p>
    </Card>
  )
}

const outline = 'flex items-center gap-2 rounded-full border border-white/30 px-4 py-1.5 text-sm hover:bg-white/10 disabled:opacity-40'

/** Kartu akun YouTube: login kode perangkat (tanpa cookie), akun yang sedang dipakai, dan cara cadangan. */
function AccountCard(): JSX.Element {
  const t = useT()
  const [status, setStatus] = useState<AuthStatus | null>(null)
  const [account, setAccount] = useState<AccountInfo | null>(null)
  const [accountLoading, setAccountLoading] = useState(false)
  const [code, setCode] = useState<OAuthCode | null>(null)
  const [busy, setBusy] = useState(false)
  const [cookieBrowser, setCookieBrowser] = useState('firefox')
  const [showOther, setShowOther] = useState(false)

  const fail = (c: string): void => useToast.getState().push(tr(`err.${c}` as never), 'error')

  const refresh = async (): Promise<void> => {
    const r = await window.api.authStatus()
    const st = r.ok ? r.data : { loggedIn: false }
    setStatus(st)
    if (st.loggedIn) {
      setAccountLoading(true)
      const a = await window.api.authAccount()
      setAccount(a.ok ? a.data : null)
      setAccountLoading(false)
    } else setAccount(null)
  }

  useEffect(() => {
    void refresh()
    return window.api.onOauthCode(setCode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const done = async (r: { ok: true; data: AuthStatus } | { ok: false; error: { code: string; message: string } }): Promise<void> => {
    if (r.ok) {
      useToast.getState().push(r.data.loggedIn ? t('settings.loggedIn') : t('settings.importNone'), r.data.loggedIn ? 'info' : 'error')
      await refresh()
    } else if (r.error.message === 'CANCELLED') {
      /* dibatalkan pengguna */
    } else if (r.error.message === 'EXPIRED') useToast.getState().push(t('settings.codeExpired'), 'error')
    else if (['BROWSER_LOCKED', 'BROWSER_ENCRYPTED', 'BROWSER_NOT_FOUND', 'BROWSER_NOT_SIGNED_IN'].includes(r.error.message)) {
      useToast.getState().push(t(`settings.${r.error.message}` as never), 'error')
    } else fail(r.error.code)
  }

  const startDirect = async (): Promise<void> => {
    setBusy(true)
    const r = await window.api.authLogin()
    setBusy(false)
    if (r.ok && !r.data.loggedIn) useToast.getState().push(t('settings.directFailed'), 'error')
    else await done(r)
  }
  const startOauth = async (): Promise<void> => {
    setBusy(true)
    setCode(null)
    const r = await window.api.authOauthStart()
    setBusy(false)
    setCode(null)
    await done(r)
  }
  const cancelOauth = (): void => void window.api.authOauthCancel()
  const importBrowser = async (): Promise<void> => {
    setBusy(true)
    const r = await window.api.authImportBrowser(cookieBrowser)
    setBusy(false)
    await done(r)
  }
  const importFile = async (): Promise<void> => {
    setBusy(true)
    const r = await window.api.authImport()
    setBusy(false)
    await done(r)
  }
  const logout = async (): Promise<void> => {
    setBusy(true)
    const r = await window.api.authLogout()
    setBusy(false)
    if (r.ok) await refresh()
    else fail(r.error.code)
  }
  const copy = (text: string): void => {
    void navigator.clipboard?.writeText(text).then(
      () => useToast.getState().push(t('common.copied')),
      () => undefined
    )
  }

  const loggedIn = status?.loggedIn ?? false

  return (
    <Card title={t('settings.account')}>
      <p className="mb-3 text-sm text-muted">{t('settings.accountDesc')}</p>

      {status === null && <p className="text-sm text-muted">…</p>}

      {loggedIn && (
        <div className="flex flex-wrap items-center gap-3">
          {account?.photo ? (
            <img src={account.photo} alt="" referrerPolicy="no-referrer" className="h-11 w-11 rounded-full object-cover" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-accent/30 text-lg font-bold">
              {(account?.name ?? '?').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold">
              {account?.name ?? (accountLoading ? '…' : t('settings.accountUnknown'))}
            </div>
            <div className="truncate text-xs text-muted">
              {[account?.handle, status?.method === 'oauth' ? t('settings.viaCode') : t('settings.viaCookies')].filter(Boolean).join(' · ')}
            </div>
          </div>
          <button className={outline} disabled={busy} onClick={() => void logout()}>
            <LogOut size={16} /> {t('settings.logout')}
          </button>
        </div>
      )}

      {status !== null && !loggedIn && (
        <>
          {code ? (
            <div className="rounded-xl bg-elevated p-4">
              <p className="text-sm">{t('settings.codeStep')}</p>
              <div className="my-3 flex flex-wrap items-center gap-3">
                <span className="rounded-lg bg-black/40 px-4 py-2 font-mono text-2xl font-bold tracking-widest">{code.code}</span>
                <button className={outline} onClick={() => copy(code.code)}>
                  <Copy size={16} /> {t('common.copy')}
                </button>
                <button className={outline} onClick={() => void window.api.authOauthOpen()}>
                  <ExternalLink size={16} /> {t('settings.openDevicePage')}
                </button>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted">
                <Loader2 size={14} className="animate-spin" /> {t('settings.waitingAuth')}
                <button className="underline hover:text-white" onClick={cancelOauth}>
                  {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button className={`${outline} bg-white/10`} disabled={busy} onClick={() => void startDirect()}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} {t('settings.signInDirect')}
              </button>
              <button className={outline} disabled={busy} onClick={() => void startOauth()}>
                <LogIn size={16} /> {t('settings.signInCode')}
              </button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">{t('settings.signInDirectNote')}</p>

          <button className="mt-3 text-xs text-muted underline hover:text-white" onClick={() => setShowOther((v) => !v)}>
            {t('settings.otherWays')}
          </button>
          {showOther && (
            <div className="mt-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={cookieBrowser}
                  onChange={(e) => setCookieBrowser(e.target.value)}
                  aria-label={t('settings.cookieBrowser')}
                  className="rounded-full border border-line bg-elevated px-3 py-1.5 text-sm outline-none"
                >
                  {['firefox', 'chrome', 'edge', 'brave'].map((b) => (
                    <option key={b} value={b}>
                      {b.charAt(0).toUpperCase() + b.slice(1)}
                    </option>
                  ))}
                </select>
                <button className={outline} disabled={busy} onClick={() => void importBrowser()}>
                  <LogIn size={16} /> {t('settings.importBrowser')}
                </button>
                <button className={outline} disabled={busy} onClick={() => void importFile()}>
                  <FileUp size={16} /> {t('settings.importCookies')}
                </button>
              </div>
              <p className="mt-2 text-xs text-muted">{t('settings.loginBrowser')}</p>
            </div>
          )}
        </>
      )}
      <p className="mt-3 text-xs text-muted">{t('settings.loginNote')}</p>
    </Card>
  )
}

export function SettingsPage(): JSX.Element {
  const t = useT()
  const theme = useTheme((x) => x.theme)
  const accent = useTheme((x) => x.accent)
  const [app, setApp] = useState<AppSettings | null>(null)
  const [ytdlp, setYtdlp] = useState<YtDlpInfo | null>(null)
  const [updating, setUpdating] = useState(false)
  const [integ, setInteg] = useState<IntegrationsStatus | null>(null)
  const [lbToken, setLbToken] = useState('')
  const [lbUser, setLbUser] = useState<string | null>(null)
  const [discordId, setDiscordId] = useState('')
  const [proxy, setProxy] = useState('')
  const [lfmKey, setLfmKey] = useState('')
  const [lfmSecret, setLfmSecret] = useState('')
  const [lfmBusy, setLfmBusy] = useState(false)
  const [recording, setRecording] = useState<'toggle' | 'next' | 'prev' | null>(null)
  const visualizer = usePlayback((s) => s.visualizer)
  const setVisualizer = usePlayback((s) => s.setVisualizer)

  const fail = (code: string): void => useToast.getState().push(tr(`err.${code}` as never), 'error')

  useEffect(() => {
    void window.api.appSettingsGet().then((r) => {
      if (r.ok) {
        setApp(r.data)
        setProxy(r.data.proxy)
      }
    })
    void window.api.ytdlpInfo().then((r) => r.ok && setYtdlp(r.data))
    void window.api.integrationsGet().then((r) => {
      if (r.ok) {
        setInteg(r.data)
        setDiscordId(r.data.discordClientId)
        setLfmKey(r.data.lastfmApiKey)
      }
    })
  }, [])

  const patch = async (p: Partial<AppSettings>): Promise<void> => {
    const r = await window.api.appSettingsSet(p)
    if (r.ok) setApp(r.data)
    else fail(r.error.code)
  }

  const saveInteg = async (patch: { listenbrainzToken?: string; discordClientId?: string }): Promise<void> => {
    const r = await window.api.integrationsSet(patch)
    if (r.ok) {
      setInteg(r.data)
      setLbToken('')
      useToast.getState().push(tr('integ.saved'))
    } else fail(r.error.code)
  }

  const lfmRun = async (fn: () => Promise<{ ok: true; data: IntegrationsStatus } | { ok: false; error: { code: string } }>): Promise<void> => {
    setLfmBusy(true)
    const r = await fn()
    setLfmBusy(false)
    if (r.ok) {
      setInteg(r.data)
      setLfmSecret('')
    } else fail(r.error.code)
  }

  /** Ubah KeyboardEvent menjadi accelerator Electron; null bila kombinasi tidak didukung. */
  const toAccelerator = (e: React.KeyboardEvent): string | null => {
    const map: Record<string, string> = { MediaPlayPause: 'MediaPlayPause', MediaTrackNext: 'MediaNextTrack', MediaTrackPrevious: 'MediaPreviousTrack', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down', ' ': 'Space' }
    if (e.key === 'MediaPlayPause' || e.key === 'MediaTrackNext' || e.key === 'MediaTrackPrevious') return map[e.key]
    const mods = [e.ctrlKey || e.metaKey ? 'CommandOrControl' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : ''].filter(Boolean)
    if (mods.length === 0) return null // pintasan global tanpa modifier akan merebut tombol biasa
    const k = map[e.key] ?? (/^[a-z0-9]$/i.test(e.key) ? e.key.toUpperCase() : /^F([1-9]|1\d|2[0-4])$/.test(e.key) ? e.key : null)
    return k ? [...mods, k].join('+') : null
  }

  const testLb = async (): Promise<void> => {
    const r = await window.api.listenbrainzTest()
    if (r.ok) setLbUser(r.data)
    else {
      setLbUser(null)
      fail(r.error.code)
    }
  }

  const update = async (): Promise<void> => {
    setUpdating(true)
    const r = await window.api.ytdlpUpdate()
    setUpdating(false)
    if (r.ok) setYtdlp(r.data)
    else fail(r.error.code)
  }

  return (
    <PageShell title={t('settings.title')}>
      <Card title={t('settings.appearance')}>
        <div className="mb-1 text-xs text-muted">{t('settings.theme')}</div>
        <div className="mb-4 flex flex-wrap gap-3">
          {(Object.keys(THEMES) as ThemeName[]).map((k) => (
            <button
              key={k}
              onClick={() => useTheme.getState().setTheme(k)}
              aria-pressed={theme === k}
              className={`flex w-24 flex-col items-center gap-1.5 rounded-xl border p-2 text-xs transition-colors ${
                theme === k ? 'border-accent text-white' : 'border-line text-muted hover:text-white'
              }`}
            >
              <span
                className="block h-10 w-full rounded-lg border border-white/10"
                style={{ background: `linear-gradient(135deg, rgb(${THEMES[k].base}) 0 50%, rgb(${THEMES[k].elevated}) 50% 100%)` }}
              />
              {t(`settings.theme.${k}` as never)}
            </button>
          ))}
        </div>
        <div className="mb-1 text-xs text-muted">{t('settings.accent')}</div>
        <div className="flex flex-wrap gap-3">
          {(Object.keys(ACCENTS) as AccentName[]).map((k) => (
            <button
              key={k}
              onClick={() => useTheme.getState().setAccent(k)}
              aria-pressed={accent === k}
              aria-label={k}
              title={k}
              className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${accent === k ? 'border-white' : 'border-transparent'}`}
              style={{ background: `rgb(${ACCENTS[k]})` }}
            />
          ))}
        </div>
      </Card>

      <AccountCard />

      <UpdateCard />

      <Card title={t('settings.general')}>
        {app && (
          <>
            <Switch checked={app.notifications} onChange={(v) => void patch({ notifications: v })} label={t('settings.notifications')} />
            <Switch checked={app.autoUpdate} onChange={(v) => void patch({ autoUpdate: v })} label={t('settings.autoUpdate')} />
            <Switch checked={app.lowMemory} onChange={(v) => void patch({ lowMemory: v })} label={t('settings.lowMemory')} />
            <p className="text-xs text-muted">{t('settings.lowMemoryHint')}</p>
            <button className={`${outline} mt-3`} onClick={() => void window.api.appRelaunch()}>
              <RefreshCw size={16} /> {t('settings.restartNow')}
            </button>
          </>
        )}
      </Card>

      <Card title={t('settings.playback')}>
        {app && (
          <>
            <Switch checked={app.hideExplicit} onChange={(v) => void patch({ hideExplicit: v })} label={t('settings.hideExplicit')} />
            <Switch checked={app.sponsorBlock} onChange={(v) => void patch({ sponsorBlock: v })} label={t('settings.sponsorBlock')} />
            <p className="mb-2 text-xs text-muted">{t('settings.sponsorBlockHint')}</p>
            <Switch checked={visualizer} onChange={setVisualizer} label={t('settings.visualizer')} />
            <div className="mt-3 flex items-center gap-3 text-sm">
              <label htmlFor="start-page" className="text-muted">
                {t('settings.startPage')}
              </label>
              <select
                id="start-page"
                value={app.startPage}
                onChange={(e) => void patch({ startPage: e.target.value as AppSettings['startPage'] })}
                className="rounded-md border border-line bg-elevated px-2 py-1.5 text-sm outline-none"
              >
                <option value="home">{t('nav.home')}</option>
                <option value="explore">{t('nav.explore')}</option>
                <option value="library">{t('nav.library')}</option>
              </select>
            </div>
          </>
        )}
      </Card>

      <Card title={t('settings.shortcuts')}>
        <p className="mb-3 text-sm text-muted">{t('settings.shortcutsDesc')}</p>
        {app &&
          (['toggle', 'next', 'prev'] as const).map((k) => (
            <div key={k} className="mb-2 flex flex-wrap items-center gap-3 text-sm">
              <span className="w-28 text-muted">{t(`settings.sc.${k}` as never)}</span>
              <input
                readOnly
                value={recording === k ? t('settings.pressKeys') : app.shortcuts[k]}
                onFocus={() => setRecording(k)}
                onBlur={() => setRecording(null)}
                onKeyDown={(e) => {
                  if (recording !== k) return
                  e.preventDefault()
                  if (e.key === 'Escape') {
                    setRecording(null)
                    e.currentTarget.blur()
                    return
                  }
                  const acc = toAccelerator(e)
                  if (!acc) return
                  void patch({ shortcuts: { ...app.shortcuts, [k]: acc } })
                  e.currentTarget.blur()
                }}
                aria-label={t(`settings.sc.${k}` as never)}
                className="w-56 cursor-pointer rounded-md border border-line bg-elevated px-3 py-1.5 font-mono text-xs outline-none focus:border-white/40"
              />
            </div>
          ))}
        <button
          className={`${outline} mt-2`}
          onClick={() => void patch({ shortcuts: { toggle: 'MediaPlayPause', next: 'MediaNextTrack', prev: 'MediaPreviousTrack' } })}
        >
          {t('eq.reset')}
        </button>
      </Card>

      <Card title={t('settings.network')}>
        <p className="mb-3 text-sm text-muted">{t('settings.proxyDesc')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={proxy}
            onChange={(e) => setProxy(e.target.value.trim())}
            maxLength={200}
            placeholder="socks5://127.0.0.1:1080"
            aria-label="Proxy"
            className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-1.5 font-mono text-sm outline-none focus:border-white/40"
          />
          <button className={outline} disabled={!app || proxy === app.proxy} onClick={() => void patch({ proxy })}>
            {t('integ.save')}
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">{t('settings.proxyHint')}</p>
      </Card>

      <Card title={t('integ.title')}>
        <p className="mb-3 text-sm text-muted">{t('integ.desc')}</p>

        <div className="mb-1 text-sm font-medium">ListenBrainz</div>
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <input
            type="password"
            value={lbToken}
            onChange={(e) => setLbToken(e.target.value)}
            maxLength={64}
            autoComplete="off"
            placeholder={integ?.listenbrainzConfigured ? t('integ.tokenSaved') : t('integ.tokenPlaceholder')}
            aria-label="ListenBrainz token"
            className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-1.5 text-sm outline-none focus:border-white/40"
          />
          <button className={outline} disabled={!lbToken.trim()} onClick={() => void saveInteg({ listenbrainzToken: lbToken })}>
            {t('integ.save')}
          </button>
          {integ?.listenbrainzConfigured && (
            <>
              <button className={outline} onClick={() => void testLb()}>
                {t('integ.test')}
              </button>
              <button className={outline} onClick={() => void saveInteg({ listenbrainzToken: '' })}>
                {t('integ.remove')}
              </button>
            </>
          )}
        </div>
        {lbUser !== null && <p className="mb-2 text-xs text-green-300">{t('integ.connectedAs', { name: lbUser })}</p>}
        <p className="mb-4 text-xs text-muted">{t('integ.lbHint')}</p>

        <div className="mb-1 text-sm font-medium">Last.fm</div>
        {integ?.lastfmUser ? (
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-green-300">{t('integ.connectedAs', { name: integ.lastfmUser })}</span>
            <button className={outline} disabled={lfmBusy} onClick={() => void lfmRun(() => window.api.lastfmOff())}>
              {t('integ.remove')}
            </button>
          </div>
        ) : (
          <div className="mb-4">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <input
                value={lfmKey}
                onChange={(e) => setLfmKey(e.target.value.trim())}
                maxLength={32}
                autoComplete="off"
                placeholder="API key"
                aria-label="Last.fm API key"
                className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-1.5 font-mono text-xs outline-none focus:border-white/40"
              />
              <input
                type="password"
                value={lfmSecret}
                onChange={(e) => setLfmSecret(e.target.value.trim())}
                maxLength={32}
                autoComplete="off"
                placeholder="Shared secret"
                aria-label="Last.fm shared secret"
                className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-1.5 font-mono text-xs outline-none focus:border-white/40"
              />
              <button
                className={outline}
                disabled={lfmBusy || !/^[a-f0-9]{32}$/i.test(lfmKey) || !/^[a-f0-9]{32}$/i.test(lfmSecret)}
                onClick={() => void lfmRun(async () => {
                  const k = await window.api.lastfmKeys(lfmKey, lfmSecret)
                  return k.ok ? window.api.lastfmStart() : k
                })}
              >
                {t('integ.lfmConnect')}
              </button>
            </div>
            {integ?.lastfmPending && (
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="text-muted">{t('integ.lfmApprove')}</span>
                <button className={outline} disabled={lfmBusy} onClick={() => void lfmRun(() => window.api.lastfmFinish())}>
                  {t('integ.lfmDone')}
                </button>
              </div>
            )}
            <p className="mt-1 text-xs text-muted">{t('integ.lfmHint')}</p>
          </div>
        )}

        <div className="mb-1 text-sm font-medium">Discord Rich Presence</div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={discordId}
            onChange={(e) => setDiscordId(e.target.value.replace(/\D/g, ''))}
            maxLength={25}
            inputMode="numeric"
            placeholder={t('integ.discordPlaceholder')}
            aria-label="Discord Application ID"
            className="min-w-0 flex-1 rounded-md border border-line bg-elevated px-3 py-1.5 text-sm outline-none focus:border-white/40"
          />
          <button className={outline} onClick={() => void saveInteg({ discordClientId: discordId })}>
            {t('integ.save')}
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">{t('integ.discordHint')}</p>
      </Card>

      <Card title="yt-dlp">
        <p className="mb-3 text-sm text-muted">{t('settings.ytdlpDesc')}</p>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>
            {t('settings.ytdlpVersion')}: <span className="font-mono">{ytdlp?.version ?? '—'}</span>
          </span>
          <button className={outline} disabled={updating || ytdlp?.updating} onClick={() => void update()}>
            <RefreshCw size={16} className={updating || ytdlp?.updating ? 'animate-spin' : ''} /> {t('settings.ytdlpUpdate')}
          </button>
          {ytdlp?.lastResult && <span className="text-xs text-muted">{ytdlp.lastResult}</span>}
        </div>
      </Card>
    </PageShell>
  )
}
