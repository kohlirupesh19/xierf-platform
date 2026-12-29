import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { getCurrentIssue, getJournalSettings } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { IssueDetailView } from '@/components/IssueDetailView';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Current Issue',
  description: 'Latest published issue and complete table of contents from XIERF journals.',
};

export default async function CurrentIssuePage() {
  const [settings, issue] = await Promise.all([
    getJournalSettings(),
    getCurrentIssue(),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Current Issue', href: '/current-issue' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Current Issue
        </h1>
      </div>

      {!issue ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-4 font-serif text-2xl font-semibold text-navy-950">
            No issue has been published yet. Please check back for future publications.
          </h2>
          <p className="mx-auto mt-2 max-w-lg font-body text-sm text-ink-muted">
            Once the editorial office publishes an issue, its cover, editorial note, table of contents, and PDFs will appear here automatically.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3 font-sans text-xs font-medium">
            <Link
              href="/author-guidelines"
              className="rounded border border-border-hairline bg-white px-4 py-2 text-navy-900 hover:bg-surface"
            >
              Author Guidelines
            </Link>
            <Link
              href="/submission"
              className="rounded bg-navy-900 px-4 py-2 text-white hover:bg-navy-800"
            >
              Submit Manuscript
            </Link>
          </div>
        </div>
      ) : (
        <IssueDetailView issue={issue} settings={settings} />
      )}
    </div>
  );
}
