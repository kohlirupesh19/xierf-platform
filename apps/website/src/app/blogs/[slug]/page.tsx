import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Calendar, User } from 'lucide-react';
import { formatDate, getBlogBySlug } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getBlogBySlug(slug);
  if (!post) return { title: 'Blog Post Not Found' };
  return {
    title: `${post.title} — Blogs`,
    description: post.excerpt || post.title,
  };
}

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getBlogBySlug(slug);
  if (!post) notFound();

  return (
    <article className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Blogs', href: '/blogs' },
          { label: post.title, href: `/blogs/${post.slug}` },
        ]}
      />

      <header className="mt-5 space-y-4 border-b border-[#E5E5E5] pb-6">
        <div className="flex flex-wrap items-center gap-3 font-sans text-xs text-[#525252]">
          {post.category && (
            <span className="rounded-full bg-[#050505] px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]">
              {post.category}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDate(post.publishedAt)}
          </span>
          {post.authorName && (
            <span className="inline-flex items-center gap-1 font-medium text-[#050505]">
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              {post.authorName}
            </span>
          )}
        </div>

        <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.015em] text-[#050505] sm:text-4xl">
          {post.title}
        </h1>

        {post.excerpt && (
          <p className="font-body text-lg leading-relaxed text-[#525252]">{post.excerpt}</p>
        )}
      </header>

      {post.coverImageUrl && (
        <figure className="mt-6 overflow-hidden rounded-[12px] border border-[#E5E5E5]">
          <img
            src={post.coverImageUrl}
            alt={post.title}
            className="max-h-[460px] w-full object-cover"
          />
        </figure>
      )}

      <div
        className="academic-prose mt-8"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.contentHtml) }}
      />

      <div className="mt-10 border-t border-[#E5E5E5] pt-6">
        <Link
          href="/blogs"
          className="inline-flex items-center gap-2 font-sans text-sm font-semibold text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4 hover:bg-[#D8FD34]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to All Blogs</span>
        </Link>
      </div>
    </article>
  );
}
