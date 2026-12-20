import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  formatDate,
  getJournalSettings,
  getMainWebsitePolicy,
  listMainWebsitePolicies,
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
  const policy = await getMainWebsitePolicy(slug);
  if (!policy) return { title: 'Policy Not Found' };
  return {
    title: policy.seoTitle || policy.title,
    description: policy.seoDescription || policy.summary || undefined,
  };
}

export default async function MainSitePolicyDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [settings, pages, allPolicies, policy] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
    listMainWebsitePolicies(),
    getMainWebsitePolicy(slug),
  ]);

  if (!policy || !policy.contentHtml) notFound();

  const relatedPolicies = allPolicies.filter((p) => p.slug !== policy.slug).slice(0, 6);

  return (
    <PolicyLayout
      title={policy.title}
      subtitle={policy.summary}
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Policies', href: '/policies/privacy-policy' },
        { label: policy.title, href: `/policies/${policy.slug}` },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        <article className="rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <div className="mb-3">
            <span className="inline-block rounded-full bg-[#050505] px-2.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]">
              {policy.category}
            </span>
          </div>
          <div
            className="academic-prose"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(policy.contentHtml) }}
          />
          <p className="mt-8 border-t border-[#E5E5E5] pt-4 font-sans text-xs text-[#525252]">
            Last updated: {formatDate(policy.updatedAt)}
          </p>
        </article>

        {relatedPolicies.length > 0 && (
          <section className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-5">
            <h2 className="font-sans text-xs font-bold uppercase tracking-[0.06em] text-[#050505]">
              More XIERF Organization Policies
            </h2>
            <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {relatedPolicies.map((rp) => (
                <li key={rp.id}>
                  <Link
                    href={`/policies/${rp.slug}`}
                    className="block rounded-[8px] border border-[#E5E5E5] bg-white px-3.5 py-2 font-sans text-xs font-medium text-[#050505] hover:border-[#050505]"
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
