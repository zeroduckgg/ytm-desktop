import { useEffect, useState } from 'react'
import { usePlayback } from '../store/playback'
import { formatTime } from '../utils/format'
import { sleepRemainingMin } from '../utils/playbackMath'
import { getSavedSink, setOutputDevice } from '../audio/eq'
import { useT } from '../store/lang'
import { usePlayer } from '../store/player'

const SPEEDS = [0.75, 1, 1.25, 1.5, 2]
const SLEEP_MIN = [15, 30, 60]

/** Kecepatan putar + perangkat output; ditampilkan di dalam panel Equalizer. */
export function AudioOptions(): JSX.Element {
  const t = useT()
  const speed = usePlayer((s) => s.speed)
  const preservePitch = usePlayer((s) => s.preservePitch)
  const { setSpeed, togglePreservePitch } = usePlayer.getState()
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [sink, setSink] = useState(getSavedSink())
  const position = usePlayer((s) => s.position)
  const pb = usePlayback()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (pb.sleepMode !== 'timer') return
    const id = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(id)
  }, [pb.sleepMode])

  useEffect(() => {
    let alive = true
    const load = (): void => {
      void navigator.mediaDevices
        ?.enumerateDevices()
        .then((all) => alive && setDevices(all.filter((d) => d.kind === 'audiooutput')))
        .catch(() => undefined)
    }
    load()
    navigator.mediaDevices?.addEventListener?.('devicechange', load)
    return () => {
      alive = false
      navigator.mediaDevices?.removeEventListener?.('devicechange', load)
    }
  }, [])

  const chip = (active: boolean): string =>
    `rounded-full px-3 py-1 text-xs transition-colors ${active ? 'bg-white text-black' : 'bg-elevated hover:bg-white/15'}`

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3 text-sm">
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-muted">{t('audio.speed')}</span>
          <span className="tabular-nums">{speed.toFixed(2).replace(/\.?0+$/, '')}×</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {SPEEDS.map((v) => (
            <button key={v} onClick={() => setSpeed(v)} className={chip(Math.abs(speed - v) < 0.001)}>
              {v}×
            </button>
          ))}
        </div>
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.05}
          value={speed}
          aria-label={t('audio.speed')}
          onChange={(e) => setSpeed(Number(e.target.value))}
          className="mt-2 w-full accent-accent"
        />
        <label className="mt-1 flex cursor-pointer items-center justify-between gap-3 text-xs text-muted">
          <span>{t('audio.pitch')}</span>
          <input type="checkbox" role="switch" checked={preservePitch} onChange={togglePreservePitch} className="h-4 w-4 accent-accent" />
        </label>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-muted">{t('sleep.title')}</span>
          {pb.sleepMode === 'timer' && <span className="tabular-nums text-xs">{t('sleep.left').replace('{n}', String(sleepRemainingMin(pb.sleepEndsAt, now)))}</span>}
          {pb.sleepMode === 'track' && <span className="text-xs">{t('sleep.endOfTrack')}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={pb.clearSleep} className={chip(pb.sleepMode === 'off')}>
            {t('sleep.off')}
          </button>
          {SLEEP_MIN.map((m) => (
            <button key={m} onClick={() => pb.setSleepMinutes(m)} className={chip(false)}>
              {m} {t('sleep.min')}
            </button>
          ))}
          <button onClick={pb.setSleepTrackEnd} className={chip(pb.sleepMode === 'track')}>
            {t('sleep.endOfTrack')}
          </button>
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-muted">{t('ab.title')}</span>
          <span className="text-xs tabular-nums">
            {pb.abA === null ? '—' : `A ${formatTime(pb.abA)}`}
            {pb.abB !== null && ` → B ${formatTime(pb.abB)}`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => pb.cycleAB(position)} className={chip(pb.abA !== null && pb.abB === null)}>
            {pb.abA === null ? t('ab.setA') : pb.abB === null ? t('ab.setB') : t('ab.clear')}
          </button>
          {pb.abA !== null && pb.abB === null && (
            <button onClick={pb.clearAB} className={chip(false)}>
              {t('common.cancel')}
            </button>
          )}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-muted">{t('fade.title')}</span>
          <span className="tabular-nums">{pb.fadeSec === 0 ? t('sleep.off') : `${pb.fadeSec} s`}</span>
        </div>
        <input
          type="range"
          min={0}
          max={8}
          step={1}
          value={pb.fadeSec}
          aria-label={t('fade.title')}
          onChange={(e) => pb.setFade(Number(e.target.value))}
          className="w-full accent-accent"
        />
        <label className="mt-2 flex cursor-pointer items-center justify-between gap-3 text-xs text-muted">
          <span>{t('silence.title')}</span>
          <input type="checkbox" role="switch" checked={pb.skipSilence} onChange={(e) => pb.setSkipSilence(e.target.checked)} className="h-4 w-4 accent-accent" />
        </label>
      </div>

      <div>
        <label htmlFor="audio-out" className="mb-1.5 block text-muted">
          {t('audio.output')}
        </label>
        <select
          id="audio-out"
          value={sink}
          onChange={(e) => {
            setSink(e.target.value)
            void setOutputDevice(e.target.value)
          }}
          className="w-full rounded-md border border-line bg-elevated px-2 py-1.5 text-sm outline-none"
        >
          <option value="">{t('audio.outputDefault')}</option>
          {devices
            .filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications')
            .map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `${t('audio.outputDevice')} ${i + 1}`}
              </option>
            ))}
        </select>
      </div>
    </div>
  )
}
