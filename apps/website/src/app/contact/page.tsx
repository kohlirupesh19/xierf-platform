import Link from 'next/link';
import { ExternalLink, Mail, MapPin, Wrench } from 'lucide-react';
import { getJournalSettings, listPublishedPages } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Contact Us',
  description: 'Official editorial and technical contact information for IJFMA.',
};

export default async function ContactPage() {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
  ]);

  const hasAnyContact = Boolean(
    settings.journalEmail ||
      settings.editorialEmail ||
      settings.technicalEmail ||
      settings.institutionalAddress,
  );

  return (
    <PolicyLayout
      title="Contact Us"
      subtitle="Official editorial office, publication, and technical support contacts."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Contact', href: '/contact' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        {!hasAnyContact ? (
          <div className="rounded border border-border-hairline bg-surface p-8">
            <h2 className="font-serif text-xl font-semibold text-navy-950">
              Contact Information Pending Configuration
            </h2>
            <p className="mt-2 font-body text-sm text-ink-muted">
              Official email addresses and editorial office contact details will appear here once configured by an authorized administrator. No placeholder addresses or phone numbers are displayed.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {settings.journalEmail && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <Mail className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">
                  General Journal Inquiries
                </h2>
                <a
                  href={`mailto:${settings.journalEmail}`}
                  className="mt-1 block break-all font-body text-sm text-accent-blue hover:underline"
                >
                  {settings.journalEmail}
                </a>
              </div>
            )}

            {settings.editorialEmail && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <Mail className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">
                  Editorial &amp; Publication Inquiries
                </h2>
                <a
                  href={`mailto:${settings.editorialEmail}`}
                  className="mt-1 block break-all font-body text-sm text-accent-blue hover:underline"
                >
                  {settings.editorialEmail}
                </a>
              </div>
            )}

            {settings.technicalEmail && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <Wrench className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">
                  Technical Website Inquiries
                </h2>
                <a
                  href={`mailto:${settings.technicalEmail}`}
                  className="mt-1 block break-all font-body text-sm text-accent-blue hover:underline"
                >
                  {settings.technicalEmail}
                </a>
              </div>
            )}

            {settings.institutionalAddress && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <MapPin className="h-5 w-5 text-navy-800" aria-hidden="true" />
                <h2 className="mt-3 font-sans text-sm font-semibold text-navy-950">
                  Editorial Office Address
                </h2>
                <p className="mt-1 whitespace-pre-line font-body text-sm text-ink">
                  {settings.institutionalAddress}
                </p>
              </div>
            )}
          </div>
        )}

        <section className="rounded border border-border-hairline bg-surface p-6">
          <h2 className="font-serif text-xl font-semibold text-navy-950">
            Manuscript Submissions
          </h2>
          <p className="mt-1.5 font-body text-sm text-ink-muted">
            Manuscripts should be submitted via email to the editorial office with your anonymized paper and title page attached.
          </p>
          <div className="mt-4">
            {settings.googleFormUrl ? (
              <a
                href={
                  settings.googleFormUrl.includes('@') && !settings.googleFormUrl.includes('://')
                    ? `mailto:${settings.googleFormUrl}?subject=${encodeURIComponent('Manuscript Submission')}`
                    : settings.googleFormUrl
                }
                {...(settings.googleFormUrl.includes('://') && !settings.googleFormUrl.startsWith('mailto:')
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                className="inline-flex items-center gap-2 rounded-full bg-[#D8FD34] px-5 py-2.5 font-sans text-xs font-bold text-[#050505] ring-1 ring-[#050505] hover:-translate-y-0.5"
              >
                <span>
                  {settings.googleFormUrl.includes('@') && !settings.googleFormUrl.includes('://')
                    ? `Email Submission (${settings.googleFormUrl})`
                    : 'Submit Manuscript'}
                </span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/submission"
                className="inline-flex rounded border border-border-hairline bg-white px-5 py-2.5 font-sans text-xs font-medium text-navy-900 hover:bg-surface"
              >
                View Submission Instructions
              </Link>
            )}
          </div>
        </section>
      </div>
    </PolicyLayout>
  );
}
