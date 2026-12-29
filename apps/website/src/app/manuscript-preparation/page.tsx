import { getJournalSettings, getPolicyPage, listMainWebsitePolicies } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Manuscript Preparation',
  description: 'File preparation standards and checklist for IJFMA submissions.',
};

export default async function ManuscriptPreparationPage() {
  const [settings, pages, page] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
    getPolicyPage('manuscript-preparation'),
  ]);

  return (
    <PolicyLayout
      title={page?.title || 'Manuscript Preparation'}
      subtitle={
        page?.summary ||
        'File formatting, anonymization, and supplementary artifact standards.'
      }
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'For Authors', href: '/author-guidelines' },
        { label: 'Manuscript Preparation', href: '/manuscript-preparation' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="rounded border border-border-hairline bg-white p-6 md:p-8">
        {page ? (
          <div
            className="academic-prose"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }}
          />
        ) : (
          <p className="font-body text-sm text-ink-muted">
            Manuscript preparation instructions will be published by the editorial office.
          </p>
        )}
      </div>
    </PolicyLayout>
  );
}
