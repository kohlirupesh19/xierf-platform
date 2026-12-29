import Link from 'next/link';
import { formatDate, getJournalSettings, listPublishedIssues } from '@/lib/api';
import { publicationIdentity } from '@/lib/publication-identity';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { IssueCover } from '@/components/IssueCover';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Special Issues',
  description: 'Published thematic special issues from XIERF journals.',
};

export default async function SpecialIssuesPage() {
  const [settings, result] = await Promise.all([
    getJournalSettings(),
    listPublishedIssues({ special: 'true', limit: '18' }),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Special Issues', href: '/special-issues' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Special Issues
        </h1>
      </div>

      {result.data.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <p className="font-serif text-xl font-semibold text-navy-950">
            No special issues have been published yet. Please check back for future publications.
          </p>
          <p className="mt-2 font-body text-sm text-ink-muted">
            Thematic special issues curated by the editorial board will appear here when published.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {result.data.map((issue) => (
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
                    isSpecialIssue
                    className="max-w-full aspect-[4/3]"
                  />
                </div>
                <p className="mt-4 font-sans text-xs font-medium text-gold-600">
                  Vol. {issue.volumeNumber}, Issue {issue.issueNumber} &middot; Special Issue
                </p>
                <h2 className="mt-1 font-serif text-lg font-semibold leading-snug text-navy-950 group-hover:text-accent-blue">
                  {issue.title}
                </h2>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-border-hairline pt-3 font-sans text-xs text-ink-muted">
                <span>
                  {issue.publicationDate ? formatDate(issue.publicationDate) : issue.publicationYear}
                </span>
                <span>
                  {issue.articleCount} {issue.articleCount === 1 ? 'Article' : 'Articles'}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
