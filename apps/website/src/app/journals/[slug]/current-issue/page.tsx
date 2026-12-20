import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import { formatDate, getJournalIssues, getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';
import { IssueCover } from '@/components/IssueCover';

export const dynamic = 'force-dynamic';

export default async function JournalCurrentIssuePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();
  const issues = await getJournalIssues(slug);
  const current = issues[0] ?? null;

  return (
    <div>
      <JournalSubNav journal={journal} active="current-issue" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {current ? (
          <div className="grid grid-cols-1 items-center gap-8 rounded border border-border-hairline bg-white p-6 lg:grid-cols-12">
            <div className="flex justify-center lg:col-span-3">
              <IssueCover
                coverImageUrl={current.coverImageUrl}
                title={current.title}
                volumeNumber={current.volumeNumber}
                issueNumber={current.issueNumber}
                publicationYear={current.publicationYear}
                journalName={journal.name}
                journalAbbreviation={journal.acronym}
                issnOnline={journal.issnOnline}
                isSpecialIssue={current.isSpecialIssue}
              />
            </div>
            <div className="space-y-3 lg:col-span-9">
              <h2 className="font-serif text-2xl font-semibold text-navy-950">
                Volume {current.volumeNumber}, Issue {current.issueNumber} ({current.publicationYear}): {current.title}
              </h2>
              {current.publicationDate && (
                <p className="font-sans text-xs text-ink-muted">Published: {formatDate(current.publicationDate)}</p>
              )}
              {current.description && <p className="font-body text-base text-ink-muted">{current.description}</p>}
              <Link href={`/issue/${current.slug}`} className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2.5 font-sans text-sm font-medium text-white hover:bg-navy-800">
                <BookOpen className="h-4 w-4" aria-hidden="true" /> Open Issue Table of Contents
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded border border-border-hairline bg-surface p-10 text-center">
            <p className="font-body text-base text-ink-muted">No issue has been published yet. Please check back for future publications.</p>
          </div>
        )}
      </div>
    </div>
  );
}
