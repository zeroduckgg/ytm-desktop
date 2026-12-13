import { RotateCcw, X } from 'lucide-react'
import { EQ_FREQS, EQ_RANGE, PRESETS, useEq, type PresetName } from '../audio/eq'
import type { Key } from '../i18n/dictionary'
import { useT } from '../store/lang'
import { useUi } from '../store/ui'
import { AudioOptions } from './AudioOptions'

const label = (hz: number): string => (hz >= 1000 ? `${hz / 1000}k` : String(hz))

function Toggle({ checked, onChange, text, hint }: { checked: boolean; onChange: (v: boolean) => void; text: string; hint?: string }): JSX.Element {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 py-1.5 text-sm">
      <span>
        {text}
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-accent" />
    </label>
  )
}

/** Panel equalizer melayang di atas bar pemutar. */
export function EqualizerPanel(): JSX.Element | null {
  const t = useT()
  const open = useUi((s) => s.eqOpen)
  const toggle = useUi((s) => s.toggleEq)
  const s = useEq()
  if (!open) return null

  return (
    <div
      role="dialog"
      aria-label={t('eq.title')}
      className="fixed bottom-20 right-4 z-40 max-h-[75vh] w-[440px] overflow-y-auto max-w-[calc(100vw-2rem)] animate-fadeIn rounded-2xl border border-line bg-surface p-4 shadow-2xl"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold">{t('eq.title')}</h2>
        <div className="flex items-center gap-1">
          <button onClick={s.reset} title={t('eq.reset')} aria-label={t('eq.reset')} className="rounded-full p-1.5 text-muted hover:text-white">
            <RotateCcw size={16} />
          </button>
          <button onClick={toggle} aria-label={t('common.dismiss')} className="rounded-full p-1.5 text-muted hover:text-white">
            <X size={18} />
          </button>
        </div>
      </div>

      <Toggle checked={s.enabled} onChange={s.setEnabled} text={t('eq.enable')} />
      <Toggle checked={s.normalize} onChange={s.setNormalize} text={t('eq.normalize')} hint={t('eq.normalizeHint')} />

      <div className="my-3 flex items-center gap-2 text-sm">
        <label htmlFor="eq-preset" className="text-muted">
          {t('eq.preset')}
        </label>
        <select
          id="eq-preset"
          value={s.preset}
          onChange={(e) => {
            const v = e.target.value
            if (v in PRESETS) s.setPreset(v as PresetName)
          }}
          className="rounded-md border border-line bg-elevated px-2 py-1 text-sm outline-none"
        >
          {s.preset === 'custom' && <option value="custom">{t('eq.preset.custom')}</option>}
          {(Object.keys(PRESETS) as PresetName[]).map((p) => (
            <option key={p} value={p}>
              {t(`eq.preset.${p}` as Key)}
            </option>
          ))}
        </select>
      </div>

      <div className={`flex items-stretch justify-between gap-1 ${s.enabled ? '' : 'opacity-40'}`}>
        {EQ_FREQS.map((hz, i) => (
          <div key={hz} className="flex w-9 flex-col items-center gap-1">
            <span className="text-[10px] tabular-nums text-muted">{s.gains[i] > 0 ? `+${s.gains[i]}` : s.gains[i]}</span>
            <input
              type="range"
              min={-EQ_RANGE}
              max={EQ_RANGE}
              step={1}
              value={s.gains[i]}
              disabled={!s.enabled}
              aria-label={`${label(hz)} Hz`}
              onChange={(e) => s.setGain(i, Number(e.target.value))}
              style={{ writingMode: 'vertical-lr', direction: 'rtl', height: 120, width: 20 }}
              className="accent-accent"
            />
            <span className="text-[10px] text-muted">{label(hz)}</span>
          </div>
        ))}
      </div>

      <AudioOptions />
    </div>
  )
}
