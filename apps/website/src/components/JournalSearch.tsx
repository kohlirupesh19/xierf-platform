'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, Search as SearchIcon } from 'lucide-react';
import {
  ARTICLE_TYPE_LABELS,
  RESEARCH_SCOPE_CATEGORIES,
} from '@ijfma/shared-types';
import type { SearchArticlesResponse } from '@/lib/api';
import { ArticleListItem } from './ArticleListItem';

interface SearchFiltersState {
  q: string;
  field: string;
  year: string;
  type: string;
  category: string;
  volume: string;
  issue: string;
  sort: string;
  page: number;
}

export function JournalSearch({
  initialParams,
  initialResult,
}: {
  initialParams: SearchFiltersState;
  initialResult: SearchArticlesResponse;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [state, setState] = useState<SearchFiltersState>(initialParams);

  const navigateWith = (next: Partial<SearchFiltersState>) => {
    const merged: SearchFiltersState = { ...state, ...next };
    setState(merged);
    const sp = new URLSearchParams();
    if (merged.q.trim()) sp.set('q', merged.q.trim());
    if (merged.field && merged.field !== 'all') sp.set('field', merged.field);
    if (merged.year) sp.set('year', merged.year);
    if (merged.type) sp.set('type', merged.type);
    if (merged.category) sp.set('category', merged.category);
    if (merged.volume) sp.set('volume', merged.volume);
    if (merged.issue) sp.set('issue', merged.issue);
    if (merged.sort && merged.sort !== 'newest') sp.set('sort', merged.sort);
    if (merged.page > 1) sp.set('page', String(merged.page));
    const qs = sp.toString();
    startTransition(() => {
      router.push(qs ? `/search?${qs}` : '/search');
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateWith({ page: 1 });
  };

  const clearAll = () => {
    const reset: SearchFiltersState = {
      q: '',
      field: 'all',
      year: '',
      type: '',
      category: '',
      volume: '',
      issue: '',
      sort: 'newest',
      page: 1,
    };
    setState(reset);
    startTransition(() => {
      router.push('/search');
    });
  };

  const hasFilters = Boolean(
    state.q || state.year || state.type || state.category || state.volume || state.issue,
  );

  const facets = initialResult.meta.facets;
  const years = facets?.years ?? [];
  const volumes = facets?.volumes ?? [];

  return (
    <div className="space-y-8">
      {/* Main Search Input Bar */}
      <search>
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 rounded border border-border-hairline bg-surface p-4 sm:flex-row"
        >
          <div className="relative flex-1">
            <label htmlFor="search-query-input" className="sr-only">
              Search query
            </label>
            <SearchIcon
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="search-query-input"
              type="search"
              name="q"
              value={state.q}
              onChange={(e) => setState((prev) => ({ ...prev, q: e.target.value }))}
              placeholder="Search by article title, author, keyword, or DOI..."
              className="w-full rounded border border-border-hairline bg-white py-2.5 pl-10 pr-4 font-sans text-sm text-ink focus:border-accent-blue focus:outline-none"
            />
          </div>

          <div className="sm:w-40">
            <label htmlFor="search-field-select" className="sr-only">
              Search field
            </label>
            <select
              id="search-field-select"
              name="field"
              value={state.field}
              onChange={(e) => setState((prev) => ({ ...prev, field: e.target.value }))}
              className="w-full rounded border border-border-hairline bg-white px-3 py-2.5 font-sans text-sm text-ink"
            >
              <option value="all">All Fields</option>
              <option value="title">Title</option>
              <option value="author">Author</option>
              <option value="keyword">Keywords</option>
              <option value="doi">DOI</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="shrink-0 rounded bg-navy-900 px-6 py-2.5 font-sans text-sm font-medium text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
          >
            {isPending ? 'Searching…' : 'Search'}
          </button>
        </form>
      </search>

      {/* Two-Column Filter + Results Layout */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left Filter Sidebar */}
        <aside
          aria-label="Filter Search Results"
          className="space-y-6 rounded border border-border-hairline bg-white p-5 lg:col-span-3"
        >
          <div className="flex items-center justify-between border-b border-border-hairline pb-3">
            <h2 className="font-sans text-sm font-semibold text-navy-900">Filter Results</h2>
            {hasFilters && (
              <button
                type="button"
                onClick={clearAll}
                className="font-sans text-xs font-medium text-accent-blue hover:underline"
              >
                Clear All Filters
              </button>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 font-sans text-sm">
            <div>
              <label htmlFor="f-year" className="block text-xs font-semibold text-navy-900">
                Publication Year
              </label>
              <select
                id="f-year"
                value={state.year}
                onChange={(e) => navigateWith({ year: e.target.value, page: 1 })}
                className="mt-1.5 w-full rounded border border-border-hairline bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="">All Years</option>
                {years.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="f-type" className="block text-xs font-semibold text-navy-900">
                Article Category
              </label>
              <select
                id="f-type"
                value={state.type}
                onChange={(e) => navigateWith({ type: e.target.value, page: 1 })}
                className="mt-1.5 w-full rounded border border-border-hairline bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="">All Categories</option>
                {Object.entries(ARTICLE_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="f-domain" className="block text-xs font-semibold text-navy-900">
                Research Domain
              </label>
              <select
                id="f-domain"
                value={state.category}
                onChange={(e) => navigateWith({ category: e.target.value, page: 1 })}
                className="mt-1.5 w-full rounded border border-border-hairline bg-surface px-3 py-2 text-xs text-ink"
              >
                <option value="">All Domains</option>
                {RESEARCH_SCOPE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.title}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="f-vol" className="block text-xs font-semibold text-navy-900">
                  Volume
                </label>
                <select
                  id="f-vol"
                  value={state.volume}
                  onChange={(e) => navigateWith({ volume: e.target.value, page: 1 })}
                  className="mt-1.5 w-full rounded border border-border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                >
                  <option value="">All</option>
                  {volumes.map((v) => (
                    <option key={v} value={String(v)}>
                      Vol. {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="f-iss" className="block text-xs font-semibold text-navy-900">
                  Issue
                </label>
                <input
                  id="f-iss"
                  type="text"
                  inputMode="numeric"
                  value={state.issue}
                  onChange={(e) => setState((prev) => ({ ...prev, issue: e.target.value }))}
                  placeholder="#"
                  className="mt-1.5 w-full rounded border border-border-hairline bg-surface px-2.5 py-2 text-xs text-ink"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded border border-border-hairline bg-white py-2 text-xs font-semibold text-navy-900 hover:bg-surface"
            >
              Apply Filters
            </button>
          </form>
        </aside>

        {/* Right Results Pane */}
        <div className="lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-hairline pb-3 font-sans text-sm">
            <p className="text-ink-muted" aria-live="polite">
              {initialResult.ok ? (
                <>
                  Showing <strong className="text-navy-900">{initialResult.meta.total}</strong>{' '}
                  {initialResult.meta.total === 1 ? 'result' : 'results'}
                  {state.q ? (
                    <>
                      {' '}
                      for <strong className="text-navy-900">&ldquo;{state.q}&rdquo;</strong>
                    </>
                  ) : null}
                </>
              ) : (
                'Search results unavailable'
              )}
            </p>

            <div className="flex items-center gap-2">
              <label htmlFor="sort-select" className="text-xs text-ink-muted">
                Sort by:
              </label>
              <select
                id="sort-select"
                value={state.sort}
                onChange={(e) => navigateWith({ sort: e.target.value, page: 1 })}
                className="rounded border border-border-hairline bg-white px-2.5 py-1 text-xs font-medium text-ink"
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
              </select>
            </div>
          </div>

          {!initialResult.ok ? (
            <div
              role="alert"
              className="mt-6 flex items-start gap-3 rounded border border-red-200 bg-red-50 p-5 text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-sans text-sm font-semibold">
                  Unable to reach the search service
                </p>
                <p className="mt-1 font-body text-sm">
                  Please try again shortly or browse the{' '}
                  <Link href="/archives" className="underline">
                    Archives
                  </Link>
                  .
                </p>
              </div>
            </div>
          ) : isPending ? (
            <div className="mt-6 space-y-6" aria-busy="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded border border-border-hairline bg-surface"
                />
              ))}
            </div>
          ) : initialResult.data.length === 0 ? (
            <div className="mt-6 rounded border border-border-hairline bg-surface p-10 text-center">
              <p className="font-serif text-xl font-semibold text-navy-950">
                {hasFilters
                  ? 'No published articles matched your search criteria.'
                  : 'No articles are currently available.'}
              </p>
              <p className="mt-2 font-body text-sm text-ink-muted">
                {hasFilters
                  ? 'Try adjusting your keywords, search field, or filter selections.'
                  : 'Published articles will appear in search results as issues are released.'}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="mt-4 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-xs font-medium text-navy-900 hover:bg-surface"
                >
                  Clear All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border-hairline">
              {initialResult.data.map((article) => (
                <ArticleListItem key={article.id} article={article} />
              ))}
            </div>
          )}

          {initialResult.meta.totalPages > 1 && (
            <div className="mt-8 flex items-center justify-between border-t border-border-hairline pt-5 font-sans text-sm">
              <span className="text-ink-muted">
                Page {initialResult.meta.page} of {initialResult.meta.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={initialResult.meta.page <= 1 || isPending}
                  onClick={() => navigateWith({ page: initialResult.meta.page - 1 })}
                  className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={initialResult.meta.page >= initialResult.meta.totalPages || isPending}
                  onClick={() => navigateWith({ page: initialResult.meta.page + 1 })}
                  className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
