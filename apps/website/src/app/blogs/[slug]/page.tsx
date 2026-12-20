import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight, Calendar, Clock, Share2, User } from 'lucide-react';
import { formatDate, getBlogBySlug, listPublishedBlogs, SITE_URL } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { Breadcrumbs } from '@/components/Breadcrumbs';

export const dynamic = 'force-dynamic';

function estimateReadingMinutes(html: string): number {
  const plain = html.replace(/<[^>]+>/g, ' ');
  const words = plain.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getBlogBySlug(slug);
  if (!post) return { title: 'Blog Post Not Found' };
  return {
    title: `${post.title} — Blogs`,
    description: post.excerpt || post.title,
    openGraph: {
      type: 'article',
      title: post.title,
      description: post.excerpt || post.title,
      images: post.coverImageUrl ? [post.coverImageUrl] : undefined,
      publishedTime: post.publishedAt || undefined,
    },
  };
}

export default async function BlogDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [post, recentPosts] = await Promise.all([
    getBlogBySlug(slug),
    listPublishedBlogs(6),
  ]);
  if (!post) notFound();

  const readingMinutes = estimateReadingMinutes(post.contentHtml);
  const related = recentPosts.filter((p) => p.slug !== post.slug).slice(0, 3);
  const canonicalUrl = `${SITE_URL}/blogs/${post.slug}`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.excerpt || undefined,
    image: post.coverImageUrl ? [post.coverImageUrl] : undefined,
    datePublished: post.publishedAt || undefined,
    author: {
      '@type': 'Person',
      name: post.authorName || 'XIERF Team',
    },
    publisher: {
      '@type': 'Organization',
      name: 'XIERF — Excellence, Innovation, Education, Research and Future',
      url: SITE_URL,
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
  };

  return (
    <article className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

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
            <Link
              href={`/blogs?category=${encodeURIComponent(post.category)}`}
              className="rounded-full bg-[#050505] px-3 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]"
            >
              {post.category}
            </Link>
          )}
          <span className="inline-flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            {formatDate(post.publishedAt)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {readingMinutes} min read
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

      {/* Share & Back row */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-[#E5E5E5] pt-6">
        <Link
          href="/blogs"
          className="inline-flex items-center gap-2 font-sans text-sm font-semibold text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4 hover:bg-[#D8FD34]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to All Blogs</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2 font-sans text-xs">
          <span className="inline-flex items-center gap-1 text-[#525252]">
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" /> Share:
          </span>
          <a
            href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(canonicalUrl)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-[#E5E5E5] px-3 py-1 font-semibold text-[#050505] hover:border-[#050505]"
          >
            LinkedIn
          </a>
          <a
            href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(canonicalUrl)}&text=${encodeURIComponent(post.title)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-[#E5E5E5] px-3 py-1 font-semibold text-[#050505] hover:border-[#050505]"
          >
            X / Twitter
          </a>
          <a
            href={`mailto:?subject=${encodeURIComponent(post.title)}&body=${encodeURIComponent(canonicalUrl)}`}
            className="rounded-full border border-[#E5E5E5] px-3 py-1 font-semibold text-[#050505] hover:border-[#050505]"
          >
            Email
          </a>
        </div>
      </div>

      {/* Related Posts */}
      {related.length > 0 && (
        <section className="mt-12 border-t border-[#E5E5E5] pt-8">
          <h2 className="font-display text-2xl font-medium text-[#050505]">More from XIERF Blogs</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {related.map((item) => (
              <Link
                key={item.id}
                href={`/blogs/${item.slug}`}
                className="atomato-card group flex flex-col justify-between p-4 hover:border-[#050505]"
              >
                <div className="space-y-1.5">
                  {item.category && (
                    <span className="inline-block rounded-full bg-[#050505] px-2 py-0.5 font-sans text-[10px] font-bold uppercase text-[#D8FD34]">
                      {item.category}
                    </span>
                  )}
                  <h3 className="font-display text-base font-medium leading-snug text-[#050505] group-hover:underline line-clamp-2">
                    {item.title}
                  </h3>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505]">
                  Read <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}
