import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) return { title: 'Article Processing Charges (APC)' };
  return {
    title: `APC — ${journal.acronym}`,
    description: `Article Processing Charges, submission fees, waivers, and payment information for ${journal.name}.`,
  };
}

export default async function JournalApcPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="apc" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <article className="space-y-6 rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <div className="border-b border-[#E5E5E5] pb-4">
            <h2 className="font-display text-2xl font-medium text-[#050505] sm:text-3xl">
              Article Processing Charges (APC)
            </h2>
            <p className="mt-1 font-body text-sm text-[#525252]">
              Fee schedule and waiver policies for {journal.name} ({journal.acronym}).
            </p>
          </div>

          {!journal.apcFinalized ? (
            <div className="rounded-[10px] border border-[#E5E5E5] bg-[#F7F7F7] p-6">
              <p className="font-body text-base text-[#303030]">
                Article Processing Charge information will be announced by the journal editorial office.
              </p>
            </div>
          ) : (
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 font-sans text-sm">
              {journal.apcSubmissionFee && (
                <div className="rounded-[8px] border border-[#E5E5E5] bg-[#F7F7F7] p-4">
                  <dt className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#525252]">Submission Fee</dt>
                  <dd className="mt-1 font-display text-xl font-medium text-[#050505]">{journal.apcSubmissionFee}</dd>
                </div>
              )}
              {journal.apcAmount && (
                <div className="rounded-[8px] border border-[#050505] bg-[#050505] p-4 text-white">
                  <dt className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]">APC Amount</dt>
                  <dd className="mt-1 font-display text-xl font-medium text-white">
                    {journal.apcAmount} {journal.apcCurrency || ''}
                  </dd>
                </div>
              )}
              {journal.apcWaiverPolicy && (
                <div className="sm:col-span-2 rounded-[8px] border border-[#E5E5E5] p-4">
                  <dt className="text-xs font-bold uppercase tracking-[0.04em] text-[#050505]">Waiver Policy</dt>
                  <dd className="mt-1.5 whitespace-pre-line font-body text-sm leading-relaxed text-[#303030]">
                    {journal.apcWaiverPolicy}
                  </dd>
                </div>
              )}
              {journal.apcDiscountPolicy && (
                <div className="sm:col-span-2 rounded-[8px] border border-[#E5E5E5] p-4">
                  <dt className="text-xs font-bold uppercase tracking-[0.04em] text-[#050505]">Discount Policy</dt>
                  <dd className="mt-1.5 whitespace-pre-line font-body text-sm leading-relaxed text-[#303030]">
                    {journal.apcDiscountPolicy}
                  </dd>
                </div>
              )}
              {journal.apcRefundPolicy && (
                <div className="sm:col-span-2 rounded-[8px] border border-[#E5E5E5] p-4">
                  <dt className="text-xs font-bold uppercase tracking-[0.04em] text-[#050505]">Refund Policy</dt>
                  <dd className="mt-1.5 whitespace-pre-line font-body text-sm leading-relaxed text-[#303030]">
                    {journal.apcRefundPolicy}
                  </dd>
                </div>
              )}
              {journal.apcPaymentInstructions && (
                <div className="sm:col-span-2 rounded-[8px] border border-[#E5E5E5] bg-[#F7F7F7] p-4">
                  <dt className="text-xs font-bold uppercase tracking-[0.04em] text-[#050505]">Payment Instructions</dt>
                  <dd className="mt-1.5 whitespace-pre-line font-body text-sm leading-relaxed text-[#303030]">
                    {journal.apcPaymentInstructions}
                  </dd>
                </div>
              )}
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-5">
            <Link href={`/journals/${journal.slug}/submission`} className="atomato-btn-primary">
              <span>Submission Info</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href={`/journals/${journal.slug}/contact`} className="atomato-btn-secondary">
              Contact Editorial Office
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}
