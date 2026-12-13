import { Search, X } from 'lucide-react'
import { useT } from '../store/lang'

export function FilterBox({ value, onChange }: { value: string; onChange: (v: string) => void }): JSX.Element {
  const t = useT()
  return (
    <div className="relative mb-3 max-w-sm">
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={100}
        placeholder={t('filter.placeholder')}
        aria-label={t('filter.placeholder')}
        className="w-full rounded-full border border-line bg-elevated py-1.5 pl-9 pr-8 text-sm outline-none focus:border-white/40"
      />
      {value && (
        <button onClick={() => onChange('')} aria-label={t('common.dismiss')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:text-white">
          <X size={14} />
        </button>
      )}
    </div>
  )
}
