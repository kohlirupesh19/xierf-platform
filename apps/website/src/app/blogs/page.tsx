import Link from 'next/link';
import { ArrowRight, Calendar, Newspaper, User } from 'lucide-react';
import { formatDate, listPublishedBlogs } from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Blogs',
  description: 'Editorial insights, publishing guides, research highlights, and updates from XIERF.',
};

export default async function BlogsPage() {
  const posts = await listPublishedBlogs(36);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-10 border-b border-[#E5E5E5] pb-6">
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
          Editorial commentary, scholarly publishing guides, and updates from XIERF Academic Publishing.
        </p>
      </div>

      {posts.length === 0 ? (
        <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-12 text-center">
          <Newspaper className="mx-auto h-9 w-9 text-[#050505]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-xl font-medium text-[#050505]">
            No blog posts have been published yet.
          </h2>
          <p className="mt-1.5 font-body text-sm text-[#525252]">
            Articles published from the XIERF Management Dashboard under Blogs will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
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
