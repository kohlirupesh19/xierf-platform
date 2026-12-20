import { getPublicJournal, listPublicJournals } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { JournalCompareClient } from '@/components/JournalCompareClient';
import type { PublicJournalDetail } from '@ijfma/shared-types';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Compare Journals',
  description: 'Compare up to three XIERF peer-reviewed journals side-by-side by ISSN, publishing model, frequency, and editorial details.',
};

export default async function CompareJournalsPage() {
  const list = await listPublicJournals({ limit: '50' });
  const details = (
    await Promise.all(list.data.map((j) => getPublicJournal(j.slug)))
  ).filter((d): d is PublicJournalDetail => Boolean(d));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Journals', href: '/journals' },
            { label: 'Compare Journals', href: '/journals/compare' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Compare Journals
        </h1>
        <p className="mt-2 max-w-2xl font-body text-base text-ink-muted">
          Evaluate up to three XIERF journals side-by-side to find the best home for your manuscript.
        </p>
      </div>

      <JournalCompareClient journals={details} />
    </div>
  );
}
