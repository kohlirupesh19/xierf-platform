import { getJournalSettings, listMainWebsitePolicies } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Journal Information',
  description: 'Verified bibliographic and publishing metadata for IJFMA.',
};

export default async function JournalInformationPage() {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
  ]);

  const rows: Array<{ label: string; value: string }> = [
    { label: 'Journal Title', value: settings.journalName },
    { label: 'Abbreviation', value: settings.journalAbbreviation },
    { label: 'Tagline', value: settings.tagline },
    { label: 'Publication Frequency', value: settings.publicationFrequency },
    { label: 'Publication Format', value: 'Online Publication (Open Access)' },
    { label: 'Language', value: settings.language },
    { label: 'Peer Review Model', value: settings.peerReviewModel },
    { label: 'Default License', value: settings.licenseName },
    { label: 'ISSN (Online)', value: settings.issnOnline || 'Pending official registration' },
    { label: 'ISSN (Print)', value: settings.issnPrint || 'Not assigned / online-only' },
    { label: 'Publisher', value: settings.publisherName || 'Xilvora Ink Pvt Ltd' },
    {
      label: 'Indexing Status',
      value:
        settings.indexingInfo ||
        'Indexing information will be displayed only after official verification.',
    },
  ];

  return (
    <PolicyLayout
      title="Journal Information"
      subtitle="Official bibliographic specifications and publication model of IJFMA."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About', href: '/about' },
        { label: 'Journal Information', href: '/journal-information' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-4">
        <div className="overflow-x-auto rounded border border-border-hairline bg-white">
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">
              Official journal bibliographic and publication specifications
            </caption>
            <tbody className="divide-y divide-border-hairline">
              {rows.map((row) => (
                <tr key={row.label}>
                  <th
                    scope="row"
                    className="w-52 bg-surface px-4 py-3.5 align-top font-sans text-xs font-semibold uppercase tracking-[0.04em] text-navy-900"
                  >
                    {row.label}
                  </th>
                  <td className="px-4 py-3.5 font-body text-sm text-ink">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="font-sans text-xs text-ink-muted">
          ISSN, publisher registration, and indexing statuses are displayed exclusively when verified and configured by an authorized administrator.
        </p>
      </div>
    </PolicyLayout>
  );
}
