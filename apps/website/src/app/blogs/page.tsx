import Link from 'next/link';
import { ArrowRight, Calendar, Clock, Newspaper, Search, User } from 'lucide-react';
import { formatDate, listPublishedBlogs } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Blogs',
  description: 'Editorial insights, publishing guides, research highlights, and updates from XIERF.',
};

function estimateReadingMinutes(text: string | null | undefined): number {
  if (!text) return 2;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export default async function BlogsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string }>;
}) {
  const { q = '', category = '' } = await searchParams;
  const allPosts = await listPublishedBlogs(60);

  const categories = Array.from(
    new Set(allPosts.map((p) => p.category?.trim()).filter((c): c is string => Boolean(c))),
  ).sort((a, b) => a.localeCompare(b));

  const query = q.trim().toLowerCase();
  const filteredPosts = allPosts.filter((post) => {
    const matchesCategory = !category || (post.category || '').toLowerCase() === category.toLowerCase();
    const matchesQuery =
      !query ||
      post.title.toLowerCase().includes(query) ||
      (post.excerpt || '').toLowerCase().includes(query) ||
      (post.authorName || '').toLowerCase().includes(query) ||
      (post.category || '').toLowerCase().includes(query);
    return matchesCategory && matchesQuery;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-[#E5E5E5] pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Blogs', href: '/blogs' },
          ]}
        />
        <h1 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-[#050505] sm:text-[2.5rem]">
          XIERF Blogs
        </h1>
        <p className="mt-2 max-w-2xl font-body text-base text-[#525252]">
          Articles, editorial commentary, publishing guides, and organizational updates from XIERF.
        </p>

        {/* Search & Category Filter */}
        <div className="mt-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <form action="/blogs" method="GET" className="flex w-full max-w-md flex-col gap-2 sm:flex-row sm:items-center">
            {category && <input type="hidden" name="category" value={category} />}
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525252]" aria-hidden="true" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search blog posts…"
                className="atomato-input h-[40px] w-full pl-10 pr-4 text-sm"
              />
            </div>
            <button type="submit" className="atomato-btn-primary h-[40px] w-full shrink-0 px-5 text-xs sm:w-auto">
              Search
            </button>
          </form>

          {categories.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={q ? `/blogs?q=${encodeURIComponent(q)}` : '/blogs'}
                className={`rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition ${
                  !category
                    ? 'bg-[#050505] text-[#D8FD34]'
                    : 'border border-[#E5E5E5] bg-white text-[#525252] hover:border-[#050505] hover:text-[#050505]'
                }`}
              >
                All
              </Link>
              {categories.map((cat) => {
                const active = category.toLowerCase() === cat.toLowerCase();
                const href = `/blogs?category=${encodeURIComponent(cat)}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
                return (
                  <Link
                    key={cat}
                    href={href}
                    className={`rounded-full px-3.5 py-1.5 font-sans text-xs font-semibold transition ${
                      active
                        ? 'bg-[#050505] text-[#D8FD34]'
                        : 'border border-[#E5E5E5] bg-white text-[#525252] hover:border-[#050505] hover:text-[#050505]'
                    }`}
                  >
                    {cat}
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {filteredPosts.length === 0 ? (
        <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-12 text-center">
          <Newspaper className="mx-auto h-9 w-9 text-[#050505]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-medium text-[#050505]">
            {allPosts.length === 0
              ? 'No blog posts have been published yet.'
              : 'No blog posts match your search.'}
          </h2>
          <p className="mt-1.5 font-body text-sm text-[#525252]">
            {allPosts.length === 0
              ? 'Articles published from the XIERF Management Dashboard under Blogs will appear here automatically.'
              : 'Try clearing your search or selecting a different category.'}
          </p>
          {allPosts.length > 0 && (
            <Link href="/blogs" className="atomato-btn-secondary mt-5 inline-flex">
              Clear Filters
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredPosts.map((post) => (
            <Link
              key={post.id}
              href={`/blogs/${post.slug}`}
              className="atomato-card group flex flex-col justify-between overflow-hidden p-0 transition hover:-translate-y-0.5 hover:border-[#050505]"
            >
              <div>
                {post.coverImageUrl && (
                  <img
                    src={post.coverImageUrl}
                    alt={post.title}
                    loading="lazy"
                    className="aspect-[16/9] w-full border-b border-[#E5E5E5] object-cover"
                  />
                )}
                <div className="space-y-2.5 p-5">
                  <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.04em]">
                    {post.category && (
                      <span className="rounded-full bg-[#050505] px-2.5 py-0.5 text-[#D8FD34]">
                        {post.category}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-[#525252]">
                      <Calendar className="h-3 w-3" aria-hidden="true" />
                      {formatDate(post.publishedAt)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#525252]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {estimateReadingMinutes(post.excerpt)} min read
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-medium leading-snug text-[#050505] group-hover:underline">
                    {post.title}
                  </h2>
                  {post.excerpt && (
                    <p className="font-body text-sm leading-relaxed text-[#525252] line-clamp-3">
                      {post.excerpt}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-[#F0F0F0] px-5 py-3 font-sans text-xs">
                <span className="inline-flex items-center gap-1 text-[#525252]">
                  {post.authorName ? (
                    <>
                      <User className="h-3 w-3" aria-hidden="true" />
                      {post.authorName}
                    </>
                  ) : (
                    'XIERF Team'
                  )}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#050505]">
                  Read <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
