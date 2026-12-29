import Link from 'next/link';
import { Calendar, ExternalLink, Megaphone } from 'lucide-react';
import { formatDate, listCallsForPapers } from '@/lib/api';
import { safeHref } from '@/lib/urls';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Calls for Papers',
  description: 'Active calls for papers across our portfolio of scholarly journals.',
};

export default async function CallsForPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ journal?: string }>;
}) {
  const sp = await searchParams;
  const calls = await listCallsForPapers(sp.journal);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Calls for Papers', href: '/calls-for-papers' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Calls for Papers
        </h1>
        <p className="mt-2 font-body text-base text-ink-muted">
          Active thematic calls for original manuscripts across publisher journals.
        </p>
      </div>

      {calls.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <Megaphone className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
            No active calls for papers are currently posted.
          </h2>
          <p className="mx-auto mt-2 max-w-lg font-body text-sm text-ink-muted">
            When editors publish a call for papers, it will appear automatically here with deadline and submission instructions.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border-hairline rounded border border-border-hairline bg-white">
          {calls.map((call) => (
            <article key={call.id} className="space-y-2.5 p-6">
              <div className="flex flex-wrap items-center gap-3 font-sans text-xs text-ink-muted">
                {call.journal ? (
                  <Link
                    href={`/journals/${call.journal.slug}`}
                    className="rounded border border-border-hairline bg-surface px-2.5 py-0.5 font-semibold text-navy-900 hover:underline"
                  >
                    {call.journal.acronym} &middot; {call.journal.name}
                  </Link>
                ) : (
                  <span className="rounded border border-border-hairline bg-surface px-2.5 py-0.5 font-semibold text-navy-900">
                    Publisher-Wide
                  </span>
                )}
                {call.submissionDeadline && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-gold-600" aria-hidden="true" />
                    Deadline: {formatDate(call.submissionDeadline)}
                  </span>
                )}
              </div>
              <h2 className="font-serif text-xl font-semibold text-navy-950">{call.title}</h2>
              {call.description && (
                <p className="max-w-4xl font-body text-sm leading-relaxed text-ink-muted">
                  {call.description}
                </p>
              )}
              {call.guestEditors && (
                <p className="font-sans text-xs text-ink-muted">
                  <strong className="text-ink">Guest Editors:</strong> {call.guestEditors}
                </p>
              )}
              {safeHref(call.submissionUrl) && (
                <div className="pt-1">
                  <a
                    href={safeHref(call.submissionUrl) ?? undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white hover:bg-navy-800"
                  >
                    <span>Submit Manuscript</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
