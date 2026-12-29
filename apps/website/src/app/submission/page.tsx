import Link from 'next/link';
import { CheckSquare, ExternalLink, Info, Mail } from 'lucide-react';
import { getJournalSettings, listMainWebsitePolicies } from '@/lib/api';
import { mailtoHref, resolveSubmissionTarget } from '@/lib/urls';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Submission Process',
  description: 'How to submit a manuscript via email to the editorial office.',
};

const CHECKLIST = [
  'Manuscript aligns with the Aim and Scope of IJFMA.',
  'Work is original, unpublished, and not under simultaneous review elsewhere.',
  'Main manuscript file is properly anonymized for double-anonymous peer review (author names, affiliations, and file metadata removed).',
  'Separate title page prepared with full author names, affiliations, countries, ORCID (if available), and corresponding author contact.',
  'Abstract (150–300 words) and 4–6 descriptive keywords included.',
  'Figures, tables, equations, and references are formatted cleanly and numbered consecutively.',
  'Mandatory declarations prepared: funding, conflict of interest, author contributions, ethics approval (where applicable), data availability, and AI disclosure.',
];

export default async function SubmissionPage() {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
  ]);
  const target = resolveSubmissionTarget(
    settings.googleFormUrl || settings.editorialEmail || settings.journalEmail,
    settings.journalAbbreviation,
  );

  return (
    <PolicyLayout
      title="Manuscript Submission"
      subtitle="Submit anonymized manuscripts directly to the editorial office via email."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'For Authors', href: '/author-guidelines' },
        { label: 'Submission Process', href: '/submission' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        {/* Email Submission */}
        <section className="rounded border border-border-hairline bg-surface p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">
            Official Email Submission
          </h2>
          {target ? (
            <>
              <p className="mt-2 font-body text-base leading-relaxed text-ink">
                {target.isEmail
                  ? 'Send your anonymized manuscript and separate title page directly to our editorial submission email. No public website account registration is required.'
                  : 'New manuscripts are submitted via the official submission portal. No public website account registration is required.'}
              </p>
              {target.isEmail && target.email && (
                <p className="mt-3 font-sans text-sm text-ink">
                  Submission Email:{' '}
                  <a href={target.href} className="font-semibold text-navy-950 underline decoration-[#D8FD34] decoration-2 underline-offset-4">
                    {target.email}
                  </a>
                </p>
              )}
              <div className="mt-5">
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
            </>
          ) : (
            <div className="mt-4 flex items-start gap-3 rounded border border-gold-500 bg-gold-100 p-4 text-navy-900">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-gold-600" aria-hidden="true" />
              <div>
                <p className="font-sans text-sm font-semibold">
                  Submission Email Not Yet Configured
                </p>
                <p className="mt-1 font-body text-sm text-ink">
                  The editorial office has not yet published the active manuscript submission email in Journal Settings. Please check back soon or contact the editorial office for assistance.
                </p>
              </div>
            </div>
          )}
        </section>

        {/* Checklist */}
        <section className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="border-b border-border-hairline pb-3 font-serif text-2xl font-semibold text-navy-950">
            Pre-Submission Checklist
          </h2>
          <ul className="mt-5 space-y-3 font-body text-sm text-ink">
            {CHECKLIST.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-navy-800" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Submission Assistance */}
        <section className="rounded border border-border-hairline bg-white p-6">
          <h2 className="font-sans text-sm font-semibold uppercase tracking-[0.05em] text-navy-900">
            Submission Assistance
          </h2>
          {settings.editorialEmail || settings.journalEmail ? (
            <p className="mt-2 flex items-center gap-2 font-body text-sm text-ink">
              <Mail className="h-4 w-4 text-accent-blue" aria-hidden="true" />
              <span>
                For questions regarding submission preparation, contact{' '}
                <a
                  href={mailtoHref(settings.editorialEmail || settings.journalEmail) ?? undefined}
                  className="font-medium text-accent-blue hover:underline"
                >
                  {settings.editorialEmail || settings.journalEmail}
                </a>
                .
              </span>
            </p>
          ) : (
            <p className="mt-2 font-body text-sm text-ink-muted">
              Official editorial office contact information will be listed on the{' '}
              <Link href="/contact" className="text-accent-blue hover:underline">
                Contact Us
              </Link>{' '}
              page once configured.
            </p>
          )}
        </section>
      </div>
    </PolicyLayout>
  );
}
