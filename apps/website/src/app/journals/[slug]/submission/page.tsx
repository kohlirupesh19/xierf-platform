import { notFound } from 'next/navigation';
import { ExternalLink } from 'lucide-react';
import { getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const revalidate = 60;

export default async function JournalSubmissionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="submission" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="space-y-5 rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Manuscript Submission</h2>
          {journal.submissionNotice && (
            <div className="rounded border border-gold-500/70 bg-gold-100/40 p-4 font-body text-sm text-navy-950">
              {journal.submissionNotice}
            </div>
          )}
          <p className="whitespace-pre-line font-body text-base leading-relaxed text-ink">
            {journal.submissionInstructions ||
              `${journal.name} accepts manuscript submissions through its designated Google Form portal.`}
          </p>

          {journal.submissionsEnabled && journal.googleFormUrl ? (
            <a
              href={journal.googleFormUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded bg-navy-900 px-5 py-2.5 font-sans text-sm font-medium text-white hover:bg-navy-800"
            >
              <span>Open Submission Form</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : (
            <div className="rounded border border-border-hairline bg-surface p-4 font-body text-sm text-ink-muted">
              {journal.submissionsEnabled
                ? 'The submission form link for this journal has not been configured yet by the editorial office.'
                : 'Manuscript submissions are currently closed for this journal.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
