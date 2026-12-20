'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ExternalLink, Scale, X } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';

export function JournalCompareClient({
  journals,
}: {
  journals: PublicJournalDetail[];
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    journals.slice(0, 3).map((j) => j.id),
  );

  const selected = selectedIds
    .map((id) => journals.find((j) => j.id === id))
    .filter((j): j is PublicJournalDetail => Boolean(j));

  function toggleJournal(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  }

  if (journals.length === 0) {
    return (
      <div className="rounded border border-border-hairline bg-surface p-12 text-center">
        <Scale className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
        <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
          No published journals available to compare yet.
        </h2>
        <p className="mx-auto mt-2 max-w-lg font-body text-sm text-ink-muted">
          Once journals are completed and published from the XIERF Management Console, you can compare up to three journals side-by-side here.
        </p>
      </div>
    );
  }

  const rows: Array<{ label: string; render: (j: PublicJournalDetail) => React.ReactNode }> = [
    { label: 'Acronym', render: (j) => <span className="font-mono font-bold text-navy-900">{j.acronym}</span> },
    { label: 'ISO 4 Abbreviation', render: (j) => j.standardAbbreviation },
    { label: 'e-ISSN (Online)', render: (j) => j.issnOnline || 'Not yet assigned' },
    { label: 'ISSN (Print)', render: (j) => j.issnPrint || 'Not yet assigned' },
    { label: 'DOI Prefix', render: (j) => j.doiPrefix ? <span className="font-mono">{j.doiPrefix}</span> : 'Not yet assigned' },
    { label: 'Publishing Model', render: (j) => j.publishingModel || '—' },
    { label: 'Publication Frequency', render: (j) => j.publicationFrequency || '—' },
    { label: 'Peer Review Model', render: (j) => j.peerReviewModel || '—' },
    { label: 'Editor-in-Chief', render: (j) => j.editorInChiefName || 'To be announced' },
    {
      label: 'APC Status',
      render: (j) =>
        j.apcFinalized
          ? [j.apcAmount, j.apcCurrency].filter(Boolean).join(' ') || 'Finalized'
          : 'To be announced',
    },
    { label: 'Published Issues', render: (j) => j.issueCount },
    { label: 'Published Articles', render: (j) => j.articleCount },
    {
      label: 'Indexing (Verified)',
      render: (j) => j.indexingInfo || 'Not yet indexed / pending',
    },
    {
      label: 'Actions',
      render: (j) => (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/journals/${j.slug}`}
            className="inline-flex items-center gap-1 rounded border border-border-hairline bg-white px-2.5 py-1 text-xs font-medium text-navy-900 hover:bg-surface"
          >
            Visit <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          {j.submissionsEnabled && j.googleFormUrl && (
            <a
              href={
                j.googleFormUrl.includes('@') && !j.googleFormUrl.includes('://')
                  ? `mailto:${j.googleFormUrl}?subject=${encodeURIComponent(`Manuscript Submission — ${j.acronym}`)}`
                  : j.googleFormUrl
              }
              {...(j.googleFormUrl.includes('://') && !j.googleFormUrl.startsWith('mailto:')
                ? { target: '_blank', rel: 'noopener noreferrer' }
                : {})}
              className="inline-flex items-center gap-1 rounded bg-navy-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-navy-800"
            >
              Submit <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="rounded border border-border-hairline bg-surface p-4">
        <p className="mb-3 font-sans text-xs font-semibold uppercase tracking-[0.05em] text-navy-900">
          Select up to 3 journals to compare ({selected.length}/3 selected)
        </p>
        <div className="flex flex-wrap gap-2">
          {journals.map((j) => {
            const active = selectedIds.includes(j.id);
            return (
              <button
                key={j.id}
                type="button"
                onClick={() => toggleJournal(j.id)}
                className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-sans text-xs font-medium transition-colors ${
                  active
                    ? 'border-navy-900 bg-navy-900 text-white'
                    : 'border-border-hairline bg-white text-navy-900 hover:bg-slate-50'
                }`}
              >
                <span>{j.acronym}</span>
                {active && <X className="h-3 w-3" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {selected.length > 0 && (
        <div className="overflow-x-auto rounded border border-border-hairline bg-white">
          <table className="w-full border-collapse text-left font-sans text-sm">
            <thead>
              <tr className="border-b border-border-hairline bg-surface">
                <th className="w-48 px-4 py-3 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Attribute
                </th>
                {selected.map((j) => (
                  <th key={j.id} className="min-w-[220px] px-4 py-3 font-serif text-base font-semibold text-navy-950">
                    <Link href={`/journals/${j.slug}`} className="hover:text-accent-blue hover:underline">
                      {j.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border-hairline">
              {rows.map((row) => (
                <tr key={row.label} className="align-top">
                  <th scope="row" className="bg-surface/40 px-4 py-3 text-xs font-semibold text-navy-900">
                    {row.label}
                  </th>
                  {selected.map((j) => (
                    <td key={`${row.label}-${j.id}`} className="px-4 py-3 text-xs text-ink">
                      {row.render(j)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
