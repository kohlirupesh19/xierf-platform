import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicPageHref } from '@ijfma/shared-types';
import {
  formatDate,
  getJournalSettings,
  getPolicyPage,
  listPublishedPages,
} from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await getPolicyPage(slug);
  if (!page) return { title: 'Policy Page Not Found' };
  return {
    title: page.seoTitle || page.title,
    description: page.seoDescription || page.summary || undefined,
  };
}

export default async function PolicyDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [settings, pages, page] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
    getPolicyPage(slug),
  ]);

  if (!page) notFound();

  const relatedPages = pages
    .filter((p) => p.category === page.category && p.slug !== page.slug)
    .slice(0, 4);

  return (
    <PolicyLayout
      title={page.title}
      subtitle={page.summary}
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Policies', href: '/policies/publication-ethics' },
        { label: page.title, href: getPublicPageHref(page.slug) },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        <article className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <div
            className="academic-prose"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }}
          />
          <p className="mt-8 border-t border-border-hairline pt-4 font-sans text-xs text-ink-muted">
            Last updated: {formatDate(page.updatedAt)}
          </p>
        </article>

        {relatedPages.length > 0 && (
          <section className="rounded border border-border-hairline bg-surface p-5">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-navy-900">
              Related Journal Policies
            </h2>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {relatedPages.map((rp) => (
                <li key={rp.id}>
                  <Link
                    href={getPublicPageHref(rp.slug)}
                    className="block rounded border border-border-hairline bg-white px-3.5 py-2 font-sans text-xs font-medium text-accent-blue hover:border-navy-800 hover:text-navy-900"
                  >
                    {rp.title} &rarr;
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </PolicyLayout>
  );
}
