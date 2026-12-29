import Link from 'next/link';
import { ArrowRight, ExternalLink } from 'lucide-react';
import { ARTICLE_TYPE_DESCRIPTIONS } from '@ijfma/shared-types';
import { getJournalSettings, getPolicyPage, listMainWebsitePolicies } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Author Guidelines',
  description: 'Manuscript formatting, structure, declarations, and ethical requirements for IJFMA authors.',
};

export default async function AuthorGuidelinesPage() {
  const [settings, pages, page] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
    getPolicyPage('author-guidelines'),
  ]);

  return (
    <PolicyLayout
      title={page?.title || 'Author Guidelines'}
      subtitle={
        page?.summary ||
        'Manuscript structure, formatting standards, required declarations, and double-anonymous submission instructions.'
      }
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'For Authors', href: '/author-guidelines' },
        { label: 'Author Guidelines', href: '/author-guidelines' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        {/* On This Page Quick Links */}
        <div className="rounded border border-border-hairline bg-surface p-5">
          <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-navy-900">
            Author Resources
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Link
              href="/manuscript-preparation"
              className="flex items-center justify-between rounded border border-border-hairline bg-white px-3.5 py-2.5 font-sans text-xs font-medium text-navy-900 hover:border-accent-blue"
            >
              <span>Manuscript Preparation</span>
              <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </Link>
            <Link
              href="/submission"
              className="flex items-center justify-between rounded border border-border-hairline bg-white px-3.5 py-2.5 font-sans text-xs font-medium text-navy-900 hover:border-accent-blue"
            >
              <span>Submission Process</span>
              <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </Link>
            <Link
              href="/apc"
              className="flex items-center justify-between rounded border border-border-hairline bg-white px-3.5 py-2.5 font-sans text-xs font-medium text-navy-900 hover:border-accent-blue"
            >
              <span>APC &amp; Waivers</span>
              <ArrowRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* CMS Guidelines Content */}
        <div className="rounded border border-border-hairline bg-white p-6 md:p-8">
          {page ? (
            <div
              className="academic-prose"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }}
            />
          ) : (
            <p className="font-body text-sm text-ink-muted">
              Author guidelines are currently being updated by the editorial office.
            </p>
          )}
        </div>

        {/* Manuscript Categories Summary Table */}
        <section className="rounded border border-border-hairline bg-white">
          <div className="border-b border-border-hairline bg-surface px-6 py-4">
            <h2 className="font-serif text-xl font-semibold text-navy-950">
              Accepted Manuscript Categories
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-border-hairline bg-surface font-sans text-xs font-semibold uppercase tracking-[0.04em] text-navy-900">
                  <th scope="col" className="px-5 py-3">Category</th>
                  <th scope="col" className="px-5 py-3">Expected Requirements</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline font-body">
                {ARTICLE_TYPE_DESCRIPTIONS.map((item) => (
                  <tr key={item.type}>
                    <td className="w-56 px-5 py-3.5 align-top font-sans text-xs font-semibold text-navy-900">
                      {item.label}
                    </td>
                    <td className="px-5 py-3.5 text-sm text-ink">{item.requirements}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Submission Callout */}
        <div className="flex flex-col items-start justify-between gap-4 rounded border border-border-hairline bg-navy-900 p-6 text-white sm:flex-row sm:items-center">
          <div>
            <h2 className="font-serif text-xl font-semibold">Ready to Submit Your Manuscript?</h2>
            <p className="mt-1 font-body text-sm text-[#D2E4FF]">
              Review the pre-submission checklist and proceed to the official submission portal.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link
              href="/submission"
              className="rounded border border-[#354860] px-4 py-2 font-sans text-xs font-medium text-white hover:bg-navy-800"
            >
              Submission Checklist
            </Link>
            {settings.googleFormUrl && (
              <a
                href={
                  settings.googleFormUrl.includes('@') && !settings.googleFormUrl.includes('://')
                    ? `mailto:${settings.googleFormUrl}?subject=${encodeURIComponent('Manuscript Submission')}`
                    : settings.googleFormUrl
                }
                {...(settings.googleFormUrl.includes('://') && !settings.googleFormUrl.startsWith('mailto:')
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                className="inline-flex items-center gap-1.5 rounded bg-white px-4 py-2 font-sans text-xs font-semibold text-navy-950 hover:bg-surface"
              >
                <span>
                  {settings.googleFormUrl.includes('@') && !settings.googleFormUrl.includes('://')
                    ? 'Submit via Email'
                    : 'Submit Manuscript'}
                </span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    </PolicyLayout>
  );
}
