import Link from 'next/link';
import { ARTICLE_TYPE_LABELS, RESEARCH_SCOPE_CATEGORIES } from '@ijfma/shared-types';
import { listPublishedArticles } from '@/lib/api';
import { ArticleListItem } from '@/components/ArticleListItem';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Latest Articles',
  description: 'Recently published open-access scholarly articles from XIERF journals.',
};

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; category?: string; type?: string; year?: string }>;
}) {
  const sp = await searchParams;
  const result = await listPublishedArticles({
    page: sp.page || '1',
    limit: '12',
    category: sp.category,
    type: sp.type,
    year: sp.year,
  });

  const buildPageHref = (pageNum: number) => {
    const p = new URLSearchParams();
    if (sp.type) p.set('type', sp.type);
    if (sp.category) p.set('category', sp.category);
    if (sp.year) p.set('year', sp.year);
    p.set('page', String(pageNum));
    return `/articles?${p.toString()}`;
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Latest Articles', href: '/articles' },
          ]}
        />
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
              Latest Published Articles
            </h1>
            <p className="mt-2 font-body text-base text-ink-muted">
              Peer-reviewed open-access research published in XIERF journals.
            </p>
          </div>
          <Link
            href="/search"
            className="rounded border border-border-hairline bg-surface px-4 py-2 font-sans text-xs font-medium text-navy-900 hover:bg-white"
          >
            Advanced Article Search &rarr;
          </Link>
        </div>
      </div>

      {/* Filter strip */}
      <search>
        <form
          method="GET"
          action="/articles"
          className="mb-6 grid grid-cols-1 gap-3 rounded border border-border-hairline bg-surface p-4 sm:grid-cols-4"
        >
          <div>
            <label htmlFor="filter-type" className="block font-sans text-xs font-semibold text-navy-900">
              Article Category
            </label>
            <select
              id="filter-type"
              name="type"
              defaultValue={sp.type || ''}
              className="mt-1 w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            >
              <option value="">All Categories</option>
              {Object.entries(ARTICLE_TYPE_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className="block font-sans text-xs font-semibold text-navy-900">
              Research Domain
            </label>
            <select
              id="filter-category"
              name="category"
              defaultValue={sp.category || ''}
              className="mt-1 w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            >
              <option value="">All Domains</option>
              {RESEARCH_SCOPE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.title}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-year" className="block font-sans text-xs font-semibold text-navy-900">
              Year
            </label>
            <input
              id="filter-year"
              name="year"
              type="text"
              inputMode="numeric"
              defaultValue={sp.year || ''}
              placeholder="e.g. 2026"
              className="mt-1 w-full rounded border border-border-hairline bg-white px-3 py-2 font-sans text-sm text-ink"
            />
          </div>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="w-full rounded bg-navy-900 px-4 py-2 font-sans text-sm font-medium text-white hover:bg-navy-800"
            >
              Apply Filter
            </button>
            {(sp.type || sp.category || sp.year) && (
              <Link
                href="/articles"
                className="shrink-0 rounded border border-border-hairline bg-white px-3 py-2 font-sans text-xs font-medium text-ink-muted hover:text-navy-900"
              >
                Clear
              </Link>
            )}
          </div>
        </form>
      </search>

      {result.data.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <p className="font-serif text-xl font-semibold text-navy-950">
            No articles are currently available.
          </p>
          <p className="mt-2 font-body text-sm text-ink-muted">
            {sp.type || sp.category || sp.year
              ? 'No published articles matched your selected filters.'
              : 'Published peer-reviewed articles will appear here once an issue is released.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border-hairline">
          {result.data.map((article) => (
            <ArticleListItem key={article.id} article={article} />
          ))}
        </div>
      )}

      {result.meta.totalPages > 1 && (
        <div className="mt-10 flex items-center justify-between border-t border-border-hairline pt-5 font-sans text-sm">
          <span className="text-ink-muted">
            Page {result.meta.page} of {result.meta.totalPages} ({result.meta.total} articles)
          </span>
          <div className="flex gap-2">
            {result.meta.page > 1 && (
              <Link
                href={buildPageHref(result.meta.page - 1)}
                className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface"
              >
                Previous
              </Link>
            )}
            {result.meta.page < result.meta.totalPages && (
              <Link
                href={buildPageHref(result.meta.page + 1)}
                className="rounded border border-border-hairline bg-white px-3.5 py-1.5 text-navy-900 hover:bg-surface"
              >
                Next
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
