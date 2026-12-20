import { searchArticles } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JournalSearch } from '@/components/JournalSearch';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Search Journal Articles',
  description:
    'Discover published research across frontier artificial intelligence, autonomous agents, and intelligent computational systems.',
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    field?: string;
    year?: string;
    type?: string;
    category?: string;
    volume?: string;
    issue?: string;
    sort?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);

  const result = await searchArticles({
    q: sp.q,
    field: sp.field,
    year: sp.year,
    type: sp.type,
    category: sp.category,
    volume: sp.volume,
    issue: sp.issue,
    sort: sp.sort,
    page: String(page),
    limit: '12',
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Article Search', href: '/search' },
          ]}
        />
        <p className="mt-4 font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-accent-blue">
          Archival Index &amp; Discovery
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Search Journal Articles
        </h1>
        <p className="mt-2 max-w-3xl font-body text-base text-ink-muted">
          Discover published research across frontier artificial intelligence, autonomous agents, and intelligent computational systems.
        </p>
      </div>

      <JournalSearch
        initialParams={{
          q: sp.q || '',
          field: sp.field || 'all',
          year: sp.year || '',
          type: sp.type || '',
          category: sp.category || '',
          volume: sp.volume || '',
          issue: sp.issue || '',
          sort: sp.sort || 'newest',
          page,
        }}
        initialResult={result}
      />
    </div>
  );
}
