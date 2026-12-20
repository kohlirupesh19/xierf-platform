'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen, LayoutGrid, List, Search } from 'lucide-react';
import type { PublicJournalSummary } from '@ijfma/shared-types';

export function JournalsDirectory({
  journals,
  facets,
  initialQuery = '',
  initialDiscipline = '',
}: {
  journals: PublicJournalSummary[];
  facets: { disciplines: string[]; publishingModels: string[]; frequencies: string[] };
  initialQuery?: string;
  initialDiscipline?: string;
}) {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [query, setQuery] = useState(initialQuery);
  const [discipline, setDiscipline] = useState(initialDiscipline);
  const [model, setModel] = useState('');
  const [sort, setSort] = useState<'order' | 'name'>('order');

  const filtered = journals
    .filter((j) => {
      const q = query.trim().toLowerCase();
      if (
        q &&
        !(
          j.name.toLowerCase().includes(q) ||
          j.acronym.toLowerCase().includes(q) ||
          j.standardAbbreviation.toLowerCase().includes(q) ||
          (j.shortDescription || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      if (discipline && !j.subjectCategories.includes(discipline)) return false;
      if (model && j.publishingModel !== model) return false;
      return true;
    })
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : a.displayOrder - b.displayOrder));

  const hasFilters = Boolean(query || discipline || model);

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="grid grid-cols-1 gap-3 rounded border border-border-hairline bg-surface p-4 md:grid-cols-12">
        <div className="relative md:col-span-5">
          <label htmlFor="journal-dir-q" className="sr-only">
            Search journals
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <input
            id="journal-dir-q"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by journal name, acronym, or abbreviation..."
            className="w-full rounded border border-border-hairline bg-white py-2 pl-9 pr-3 font-sans text-sm text-ink"
          />
        </div>

        {facets.disciplines.length > 0 && (
          <div className="md:col-span-2">
            <select
              aria-label="Filter by discipline"
              value={discipline}
              onChange={(e) => setDiscipline(e.target.value)}
              className="w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            >
              <option value="">All Disciplines</option>
              {facets.disciplines.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        )}

        {facets.publishingModels.length > 0 && (
          <div className="md:col-span-2">
            <select
              aria-label="Filter by publishing model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            >
              <option value="">All Models</option>
              {facets.publishingModels.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 md:col-span-3 md:col-start-10">
          <select
            aria-label="Sort journals"
            value={sort}
            onChange={(e) => setSort(e.target.value as 'order' | 'name')}
            className="rounded border border-border-hairline bg-white px-3 py-2 font-sans text-xs font-medium text-ink"
          >
            <option value="order">Portfolio Order</option>
            <option value="name">Title (A–Z)</option>
          </select>

          <div className="inline-flex overflow-hidden rounded border border-border-hairline bg-white">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              aria-label="Card grid view"
              className={`p-2 ${viewMode === 'grid' ? 'bg-navy-900 text-white' : 'text-ink-muted hover:text-navy-900'}`}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              aria-label="Compact list view"
              className={`p-2 ${viewMode === 'list' ? 'bg-navy-900 text-white' : 'text-ink-muted hover:text-navy-900'}`}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDiscipline('');
                setModel('');
              }}
              className="rounded border border-border-hairline bg-white px-2.5 py-2 font-sans text-xs text-ink-muted hover:text-navy-900"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <BookOpen className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
            {journals.length === 0
              ? 'No journals are currently published in the public directory.'
              : 'No journals matched your search or filter criteria.'}
          </h2>
          <p className="mx-auto mt-2 max-w-lg font-body text-sm text-ink-muted">
            {journals.length === 0
              ? 'Journals appear automatically once their profiles are completed and published by an authorized administrator.'
              : 'Try adjusting your search keywords or clearing active filters.'}
          </p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((j) => (
            <Link
              key={j.id}
              href={`/journals/${j.slug}`}
              className="group flex flex-col justify-between overflow-hidden rounded border border-border-hairline bg-white transition-colors hover:border-navy-800"
            >
              <div>
                {j.coverImageUrl ? (
                  <img
                    src={j.coverImageUrl}
                    alt={`${j.name} cover`}
                    loading="lazy"
                    className="aspect-[16/10] w-full border-b border-border-hairline object-cover"
                  />
                ) : (
                  <div className="flex aspect-[16/10] flex-col justify-between border-b border-border-hairline bg-navy-900 p-5 text-white">
                    <span className="font-sans text-[11px] font-semibold uppercase tracking-[0.08em] text-[#E6D5B0]">
                      {j.acronym}
                    </span>
                    <p className="font-serif text-base font-semibold leading-snug line-clamp-3">
                      {j.name}
                    </p>
                  </div>
                )}

                <div className="p-5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.05em] text-ink-muted">
                    <span className="text-navy-900">{j.acronym}</span>
                    <span>&middot;</span>
                    <span>{j.standardAbbreviation}</span>
                  </div>
                  <h2 className="font-serif text-lg font-semibold leading-snug text-navy-950 group-hover:text-accent-blue">
                    {j.name}
                  </h2>
                  {j.shortDescription && (
                    <p className="font-body text-sm leading-relaxed text-ink-muted line-clamp-3">
                      {j.shortDescription}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border-hairline px-5 py-3 font-sans text-xs text-ink-muted">
                <span>
                  {j.issnOnline ? `e-ISSN ${j.issnOnline}` : j.publicationFrequency || 'Profile Published'}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-accent-blue group-hover:underline">
                  View Journal <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="divide-y divide-border-hairline rounded border border-border-hairline bg-white">
          {filtered.map((j) => (
            <div
              key={j.id}
              className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.05em]">
                  <span className="rounded border border-border-hairline bg-surface px-2 py-0.5 text-navy-900">
                    {j.acronym}
                  </span>
                  <span className="text-ink-muted">{j.standardAbbreviation}</span>
                  {j.issnOnline && <span className="text-ink-muted">&middot; e-ISSN {j.issnOnline}</span>}
                </div>
                <Link
                  href={`/journals/${j.slug}`}
                  className="block font-serif text-lg font-semibold text-navy-950 hover:text-accent-blue"
                >
                  {j.name}
                </Link>
                {j.shortDescription && (
                  <p className="max-w-3xl font-body text-sm text-ink-muted line-clamp-1">
                    {j.shortDescription}
                  </p>
                )}
              </div>
              <Link
                href={`/journals/${j.slug}`}
                className="inline-flex shrink-0 items-center gap-1.5 font-sans text-sm font-medium text-accent-blue hover:underline"
              >
                View Journal <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
