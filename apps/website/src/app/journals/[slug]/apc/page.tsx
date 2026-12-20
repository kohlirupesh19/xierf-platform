import { notFound } from 'next/navigation';
import { getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalApcPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="apc" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="space-y-4 rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Article Processing Charges (APC)</h2>
          {!journal.apcFinalized ? (
            <p className="font-body text-base text-ink-muted">
              Article Processing Charge information will be announced by the journal.
            </p>
          ) : (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 font-sans text-sm">
              {journal.apcSubmissionFee && (
                <div><dt className="text-ink-muted">Submission Fee</dt><dd className="font-semibold text-navy-950">{journal.apcSubmissionFee}</dd></div>
              )}
              {journal.apcAmount && (
                <div><dt className="text-ink-muted">APC Amount</dt><dd className="font-semibold text-navy-950">{journal.apcAmount} {journal.apcCurrency || ''}</dd></div>
              )}
              {journal.apcWaiverPolicy && (
                <div className="sm:col-span-2"><dt className="text-ink-muted">Waiver Policy</dt><dd className="mt-1 font-body text-ink">{journal.apcWaiverPolicy}</dd></div>
              )}
              {journal.apcDiscountPolicy && (
                <div className="sm:col-span-2"><dt className="text-ink-muted">Discount Policy</dt><dd className="mt-1 font-body text-ink">{journal.apcDiscountPolicy}</dd></div>
              )}
              {journal.apcRefundPolicy && (
                <div className="sm:col-span-2"><dt className="text-ink-muted">Refund Policy</dt><dd className="mt-1 font-body text-ink">{journal.apcRefundPolicy}</dd></div>
              )}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
