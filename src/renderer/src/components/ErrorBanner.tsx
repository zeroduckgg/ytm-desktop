import { AlertTriangle } from 'lucide-react'
import type { AppError } from '@shared/types'
import { useT } from '../store/lang'

interface Props {
  error: AppError
  onRetry?: () => void
  compact?: boolean
}

export function ErrorBanner({ error, onRetry, compact = false }: Props): JSX.Element {
  const t = useT()
  return (
    <div
      role="alert"
      className={`flex animate-fadeIn items-center gap-3 rounded-lg border border-red-500/30 bg-red-500/10 text-red-200 ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm'
      }`}
    >
      <AlertTriangle size={compact ? 16 : 18} className="shrink-0" />
      <span className="flex-1" title={error.message}>
        {t(`err.${error.code}`)}
      </span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="shrink-0 rounded-full border border-red-300/40 px-3 py-1 text-xs font-medium hover:bg-red-500/20"
        >
          {t('common.retry')}
        </button>
      )}
    </div>
  )
}
