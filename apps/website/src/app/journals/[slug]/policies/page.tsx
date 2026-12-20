import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, FileText } from 'lucide-react';
import { getPublicJournal, listJournalPages } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) return { title: 'Policies' };
  return {
    title: `Policies & Guidelines — ${journal.acronym}`,
    description: `All published editorial policies, ethics statements, and guidelines for ${journal.name}.`,
  };
}

export default async function JournalPoliciesIndexPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [journal, pages] = await Promise.all([
    getPublicJournal(slug),
    listJournalPages(slug),
  ]);
  if (!journal) notFound();

  const publishedPages = pages.filter((p) => p.isVisibleInNav);

  return (
    <div>
      <JournalSubNav journal={journal} active="policies" />
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 border-b border-[#E5E5E5] pb-4">
          <h2 className="font-display text-2xl font-medium text-[#050505] sm:text-3xl">
            Policies, Ethics &amp; Pages — {journal.acronym}
          </h2>
          <p className="mt-1.5 font-body text-sm text-[#525252]">
            All published policy, ethics, author guideline, and custom pages configured for {journal.name}.
          </p>
        </div>

        {publishedPages.length === 0 ? (
          <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#050505]" aria-hidden="true" />
            <p className="mt-3 font-body text-sm text-[#525252]">
              No policy pages have been published for this journal yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {publishedPages.map((p) => {
              const href = p.isCustom
                ? `/journals/${journal.slug}/${p.baseSlug}`
                : `/journals/${journal.slug}/policies/${p.baseSlug}`;
              return (
                <Link
                  key={p.baseSlug}
                  href={href}
                  className="atomato-card group flex flex-col justify-between p-5 hover:border-[#050505]"
                >
                  <div className="space-y-1.5">
                    <span className="inline-block rounded-full bg-[#050505] px-2.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]">
                      {p.isCustom ? 'Custom Page' : p.category}
                    </span>
                    <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">
                      {p.title}
                    </h3>
                    {p.summary && (
                      <p className="font-body text-xs leading-relaxed text-[#525252] line-clamp-2">
                        {p.summary}
                      </p>
                    )}
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505]">
                    Read Page <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
