import { getJournalSettings, listMainWebsitePolicies } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Article Processing Charges',
  description: 'APC policy, waivers, discounts, and refund details for IJFMA.',
};

export default async function ApcPage() {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
  ]);

  return (
    <PolicyLayout
      title="Article Processing Charges (APC)"
      subtitle="Transparent publication fee disclosures, waiver eligibility, and refund terms."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'For Authors', href: '/author-guidelines' },
        { label: 'Article Processing Charges', href: '/apc' },
      ]}
      settings={settings}
      pages={pages}
    >
      {!settings.apcFinalized ? (
        <div className="rounded border border-border-hairline bg-surface p-8">
          <p className="font-serif text-xl font-semibold text-navy-950">
            Article Processing Charge information will be announced by the journal.
          </p>
          <p className="mt-2 font-body text-sm leading-relaxed text-ink-muted">
            No payments are collected through this website. Any finalized fee schedule, institutional waiver terms, and payment instructions will be published here directly by the editorial office.
          </p>
        </div>
      ) : (
        <div className="space-y-6 rounded border border-border-hairline bg-white p-6 md:p-8">
          <div className="overflow-x-auto rounded border border-border-hairline">
            <table className="w-full border-collapse text-left text-sm">
              <tbody className="divide-y divide-border-hairline">
                <tr>
                  <th
                    scope="row"
                    className="w-56 bg-surface px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.04em] text-navy-900"
                  >
                    Submission Fee
                  </th>
                  <td className="px-4 py-3 font-body text-ink">
                    {settings.apcSubmissionFee || 'Not specified'}
                  </td>
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="bg-surface px-4 py-3 font-sans text-xs font-semibold uppercase tracking-[0.04em] text-navy-900"
                  >
                    Article Processing Charge
                  </th>
                  <td className="px-4 py-3 font-sans font-semibold text-navy-950">
                    {[settings.apcCurrency, settings.apcAmount].filter(Boolean).join(' ') ||
                      'Not specified'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {[
            { title: 'Waiver Policy', body: settings.apcWaiverPolicy },
            { title: 'Discount Policy', body: settings.apcDiscountPolicy },
            { title: 'Refund Policy', body: settings.apcRefundPolicy },
            { title: 'Payment Instructions', body: settings.apcPaymentInstructions },
          ]
            .filter((x) => Boolean(x.body))
            .map((x) => (
              <section key={x.title} className="border-t border-border-hairline pt-5">
                <h2 className="font-serif text-xl font-semibold text-navy-950">{x.title}</h2>
                <p className="mt-2 whitespace-pre-line font-body text-sm leading-relaxed text-ink">
                  {x.body}
                </p>
              </section>
            ))}
        </div>
      )}
    </PolicyLayout>
  );
}
