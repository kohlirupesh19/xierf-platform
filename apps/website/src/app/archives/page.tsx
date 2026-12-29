import Link from 'next/link';
import { Archive, Search } from 'lucide-react';
import { formatDate, getJournalSettings, listPublishedIssues } from '@/lib/api';
import { publicationIdentity } from '@/lib/publication-identity';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { IssueCover } from '@/components/IssueCover';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Issue Archives',
  description: 'Searchable archive of published volumes and issues across XIERF journals.',
};

export default async function ArchivesPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; volume?: string; issue?: string; q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const [settings, result] = await Promise.all([
    getJournalSettings(),
    listPublishedIssues({
      year: sp.year,
      volume: sp.volume,
      issue: sp.issue,
      q: sp.q,
      page: sp.page || '1',
      limit: '18',
    }),
  ]);

  const byYear = new Map<number, typeof result.data>();
  for (const item of result.data) {
    const arr = byYear.get(item.publicationYear) ?? [];
    arr.push(item);
    byYear.set(item.publicationYear, arr);
  }
  const sortedYears = Array.from(byYear.entries()).sort((a, b) => b[0] - a[0]);

  const buildPageHref = (nextPage: number) => {
    const p = new URLSearchParams();
    if (sp.q) p.set('q', sp.q);
    if (sp.year) p.set('year', sp.year);
    if (sp.volume) p.set('volume', sp.volume);
    if (sp.issue) p.set('issue', sp.issue);
    p.set('page', String(nextPage));
    return `/archives?${p.toString()}`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Archives', href: '/archives' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Journal Archives
        </h1>
        <p className="mt-2 font-body text-base text-ink-muted">
          Browse published volumes, back issues, and special editions.
        </p>
      </div>

      {/* Filter Bar */}
      <search>
        <form
          method="GET"
          action="/archives"
          className="grid grid-cols-1 gap-3 rounded border border-border-hairline bg-surface p-4 sm:grid-cols-12"
        >
          <div className="relative sm:col-span-5">
            <label htmlFor="archive-q" className="sr-only">
              Search issues by title or keyword
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="archive-q"
              name="q"
              type="search"
              defaultValue={sp.q || ''}
              placeholder="Search issues by title, theme, or keyword..."
              className="w-full rounded border border-border-hairline bg-white py-2 pl-9 pr-3 font-sans text-sm text-ink"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="archive-year" className="sr-only">
              Publication Year
            </label>
            <select
              id="archive-year"
              name="year"
              defaultValue={sp.year || ''}
              className="w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            >
              <option value="">All Years</option>
              {result.meta.availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="archive-volume" className="sr-only">
              Volume
            </label>
            <input
              id="archive-volume"
              name="volume"
              type="text"
              inputMode="numeric"
              defaultValue={sp.volume || ''}
              placeholder="Volume #"
              className="w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            />
          </div>

          <div className="sm:col-span-1">
            <label htmlFor="archive-issue" className="sr-only">
              Issue
            </label>
            <input
              id="archive-issue"
              name="issue"
              type="text"
              inputMode="numeric"
              defaultValue={sp.issue || ''}
              placeholder="Iss #"
              className="w-full rounded border border-border-hairline bg-white px-2.5 py-2 font-sans text-sm text-ink"
            />
          </div>

          <div className="flex items-center gap-2 sm:col-span-2">
            <button
              type="submit"
              className="w-full rounded bg-navy-900 px-4 py-2 font-sans text-sm font-medium text-white hover:bg-navy-800"
            >
              Filter
            </button>
            {(sp.q || sp.year || sp.volume || sp.issue) && (
              <Link
                href="/archives"
                className="shrink-0 rounded border border-border-hairline bg-white px-3 py-2 font-sans text-xs font-medium text-ink-muted hover:text-navy-900"
              >
                Clear
              </Link>
            )}
          </div>
        </form>
      </search>

      {sortedYears.length === 0 ? (
        <div className="mt-8 rounded border border-border-hairline bg-surface p-12 text-center">
          <Archive className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
            {sp.q || sp.year || sp.volume || sp.issue
              ? 'No published issues matched your filters.'
              : 'No issue has been published yet. Please check back for future publications.'}
          </h2>
        </div>
      ) : (
        <div className="mt-10 space-y-12">
          {sortedYears.map(([year, issues]) => (
            <section key={year} aria-labelledby={`year-${year}`}>
              <h2
                id={`year-${year}`}
                className="border-b border-border-hairline pb-2 font-serif text-2xl font-semibold text-navy-950"
              >
                {year}
              </h2>
              <div className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {issues.map((issue) => (
                  <Link
                    key={issue.id}
                    href={`/issue/${issue.slug}`}
                    className="group flex flex-col justify-between rounded border border-border-hairline bg-white p-5 transition-colors hover:border-navy-800"
                  >
                    <div>
                      <div className="flex justify-center">
                        <IssueCover
                          coverImageUrl={issue.coverImageUrl}
                          title={issue.title}
                          volumeNumber={issue.volumeNumber}
                          issueNumber={issue.issueNumber}
                          publicationYear={issue.publicationYear}
                          journalName={publicationIdentity(issue.journal, settings).name}
                          journalAbbreviation={publicationIdentity(issue.journal, settings).abbreviation}
                          issnOnline={publicationIdentity(issue.journal, settings).issnOnline}
                          isSpecialIssue={issue.isSpecialIssue}
                          className="max-w-[230px]"
                        />
                      </div>
                      <p className="mt-4 font-sans text-xs font-medium text-ink-muted">
                        Volume {issue.volumeNumber}, Issue {issue.issueNumber}
                        {issue.isSpecialIssue ? ' · Special Issue' : ''}
                      </p>
                      <h3 className="mt-1 font-serif text-lg font-semibold leading-snug text-navy-950 group-hover:text-accent-blue">
                        {issue.title}
                      </h3>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-border-hairline pt-3 font-sans text-xs text-ink-muted">
                      <span>
                        {issue.publicationDate
                          ? formatDate(issue.publicationDate)
                          : issue.publicationYear}
                      </span>
                      <span>
                        {issue.articleCount} {issue.articleCount === 1 ? 'Article' : 'Articles'}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {result.meta.totalPages > 1 && (
        <div className="mt-10 flex items-center justify-between border-t border-border-hairline pt-5 font-sans text-sm">
          <span className="text-ink-muted">
            Page {result.meta.page} of {result.meta.totalPages} ({result.meta.total} issues)
          </span>
          <div className="flex gap-2">
            {result.meta.page > 1 && (
              <Link
                href={buildPageHref(result.meta.page - 1)}
                className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface"
              >
                Previous
              </Link>
            )}
            {result.meta.page < result.meta.totalPages && (
              <Link
                href={buildPageHref(result.meta.page + 1)}
                className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
