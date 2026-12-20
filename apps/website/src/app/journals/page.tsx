import Link from 'next/link';
import { Scale } from 'lucide-react';
import { listPublicJournals } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JournalsDirectory } from '@/components/JournalsDirectory';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Browse Journals',
  description: 'Explore our portfolio of peer-reviewed scholarly journals across artificial intelligence, engineering, sciences, and society.',
};

export default async function JournalsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; discipline?: string }>;
}) {
  const sp = await searchParams;
  const result = await listPublicJournals({ limit: '50' });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border-hairline pb-6">
        <div>
          <Breadcrumbs
            items={[
              { label: 'Home', href: '/' },
              { label: 'Journals', href: '/journals' },
            ]}
          />
          <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
            Browse Journals
          </h1>
          <p className="mt-2 max-w-2xl font-body text-base text-ink-muted">
            Discover active peer-reviewed scholarly journals managed on our central publishing platform.
          </p>
        </div>
        <Link
          href="/journals/compare"
          className="inline-flex shrink-0 items-center gap-2 rounded border border-border-hairline bg-surface px-4 py-2 font-sans text-xs font-semibold text-navy-900 hover:bg-white"
        >
          <Scale className="h-4 w-4" aria-hidden="true" />
          Compare Journals
        </Link>
      </div>

      <JournalsDirectory
        journals={result.data}
        facets={result.meta.facets}
        initialQuery={sp.q || ''}
        initialDiscipline={sp.discipline || ''}
      />
    </div>
  );
}
