import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatDate, getJournalIssues, getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';
import { IssueCover } from '@/components/IssueCover';

export const dynamic = 'force-dynamic';

export default async function JournalArchivesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();
  const issues = await getJournalIssues(slug);

  return (
    <div>
      <JournalSubNav journal={journal} active="archives" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {issues.length === 0 ? (
          <div className="rounded border border-border-hairline bg-surface p-10 text-center">
            <p className="font-body text-base text-ink-muted">No issue has been published yet. Please check back for future publications.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {issues.map((issue) => (
              <Link key={issue.id} href={`/issue/${issue.slug}`} className="group flex flex-col rounded border border-border-hairline bg-white p-5 hover:border-navy-800">
                <div className="flex justify-center">
                  <IssueCover
                    coverImageUrl={issue.coverImageUrl}
                    title={issue.title}
                    volumeNumber={issue.volumeNumber}
                    issueNumber={issue.issueNumber}
                    publicationYear={issue.publicationYear}
                    journalName={journal.name}
                    journalAbbreviation={journal.acronym}
                    issnOnline={journal.issnOnline}
                    isSpecialIssue={issue.isSpecialIssue}
                    className="max-w-[220px]"
                  />
                </div>
                <p className="mt-4 font-sans text-xs text-ink-muted">Vol. {issue.volumeNumber}, Issue {issue.issueNumber}</p>
                <h2 className="mt-1 font-serif text-lg font-semibold text-navy-950 group-hover:text-accent-blue">{issue.title}</h2>
                <p className="mt-2 font-sans text-xs text-ink-muted">
                  {issue.publicationDate ? formatDate(issue.publicationDate) : issue.publicationYear} &middot; {issue.articleCount} {issue.articleCount === 1 ? 'Article' : 'Articles'}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
