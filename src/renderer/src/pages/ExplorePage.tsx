import { ErrorBanner } from '../components/ErrorBanner'
import { EmptyState, PageShell, SectionsSkeleton } from '../components/PageShell'
import { SectionRow } from '../components/SectionRow'
import { useAsync } from '../hooks/useAsync'
import { useT } from '../store/lang'

export function ExplorePage(): JSX.Element {
  const t = useT()
  const { loading, data, error, reload } = useAsync('explore', () => window.api.explore(), 5 * 60_000)

  return (
    <PageShell title={t('explore.title')}>
      {loading && <SectionsSkeleton />}
      {error && <ErrorBanner error={error} onRetry={reload} />}
      {data && data.length === 0 && <EmptyState text={t('page.empty')} />}
      {data?.map((section, i) => <SectionRow key={`${i}-${section.title}`} section={section} />)}
    </PageShell>
  )
}
