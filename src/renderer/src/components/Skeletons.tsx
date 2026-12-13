export function TrackRowSkeleton(): JSX.Element {
  return (
    <div className="flex items-center gap-3 px-3 py-2">
      <div className="skeleton h-12 w-12 shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="skeleton h-3.5 w-1/3" />
        <div className="skeleton h-3 w-1/4" />
      </div>
      <div className="skeleton h-3 w-10" />
    </div>
  )
}

export function CardSkeleton(): JSX.Element {
  return (
    <div className="space-y-2">
      <div className="skeleton aspect-square w-full" />
      <div className="skeleton h-3.5 w-3/4" />
      <div className="skeleton h-3 w-1/2" />
    </div>
  )
}

export function ListSkeleton({ rows = 8 }: { rows?: number }): JSX.Element {
  return (
    <div aria-busy="true">
      {Array.from({ length: rows }, (_, i) => (
        <TrackRowSkeleton key={i} />
      ))}
    </div>
  )
}

export function GridSkeleton({ cards = 10 }: { cards?: number }): JSX.Element {
  return (
    <div aria-busy="true" className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-4">
      {Array.from({ length: cards }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  )
}
