import type { ReactNode } from 'react'

export function PageShell({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }): JSX.Element {
  return (
    <div className="w-full px-6 py-4">
      {(title || actions) && (
        <div className="mb-6 flex items-center justify-between gap-4">
          {title && <h1 className="text-[40px] font-extrabold leading-tight tracking-tight">{title}</h1>}
          {actions}
        </div>
      )}
      {children}
    </div>
  )
}

/** Placeholder rak saat Home/Explore dimuat. */
export function SectionsSkeleton({ rows = 3 }: { rows?: number }): JSX.Element {
  return (
    <div aria-busy="true">
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="mb-8">
          <div className="skeleton mb-3 h-5 w-48" />
          <div className="flex gap-3 overflow-hidden">
            {Array.from({ length: 7 }, (_, i) => (
              <div key={i} className="w-40 shrink-0 space-y-2">
                <div className="skeleton aspect-square w-full" />
                <div className="skeleton h-3.5 w-3/4" />
                <div className="skeleton h-3 w-1/2" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ text }: { text: string }): JSX.Element {
  return <div className="animate-fadeIn py-20 text-center text-sm text-muted">{text}</div>
}
