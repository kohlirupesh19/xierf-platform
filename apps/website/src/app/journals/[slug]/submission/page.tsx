import { notFound } from 'next/navigation';
import { ExternalLink, Mail } from 'lucide-react';
import { getPublicJournal } from '@/lib/api';
import { resolveSubmissionTarget } from '@/lib/urls';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalSubmissionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  const target = resolveSubmissionTarget(journal.googleFormUrl, journal.acronym);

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
              `${journal.name} accepts manuscript submissions directly via email. Please attach your anonymized manuscript and separate title page when sending your submission.`}
          </p>

          {journal.submissionsEnabled && target ? (
            <div className="space-y-3">
              {target.isEmail && target.email && (
                <p className="font-sans text-sm text-ink">
                  Send manuscripts to:{' '}
                  <a href={target.href} className="font-semibold text-navy-950 underline decoration-[#D8FD34] decoration-2 underline-offset-4">
                    {target.email}
                  </a>
                </p>
              )}
              <a
                href={target.href}
                {...(!target.isEmail ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                className="inline-flex items-center gap-2 rounded-full bg-[#D8FD34] px-5 py-2.5 font-sans text-sm font-bold text-[#050505] ring-1 ring-[#050505] transition hover:-translate-y-0.5"
              >
                {target.isEmail ? (
                  <>
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    <span>Submit Manuscript via Email</span>
                  </>
                ) : (
                  <>
                    <span>Open Submission Portal</span>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </a>
            </div>
          ) : (
            <div className="rounded border border-border-hairline bg-surface p-4 font-body text-sm text-ink-muted">
              {journal.submissionsEnabled
                ? 'The submission email address for this journal has not been configured yet by the editorial office.'
                : 'Manuscript submissions are currently closed for this journal.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
