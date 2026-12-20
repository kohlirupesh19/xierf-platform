import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, FileText } from 'lucide-react';
import { getPublicJournal, listJournalPages } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

function isPolicyOrEthicsPage(p: { baseSlug: string; category: string }): boolean {
  const cat = (p.category || '').toUpperCase();
  const slug = (p.baseSlug || '').toLowerCase();
  return (
    cat === 'POLICY' ||
    cat === 'ETHICS' ||
    cat.includes('POLICY') ||
    cat.includes('ETHIC') ||
    slug.includes('policy') ||
    slug.includes('ethics') ||
    slug.includes('plagiarism') ||
    slug.includes('peer-review') ||
    slug.includes('retraction') ||
    slug.includes('conflict-of-interest') ||
    slug.includes('complaints-and-appeals') ||
    slug.includes('research-integrity') ||
    slug.includes('research-misconduct') ||
    slug.includes('data-availability') ||
    slug.includes('authorship') ||
    slug.includes('informed-consent') ||
    slug.includes('copyright') ||
    slug.includes('open-access') ||
    slug.includes('ai-use')
  );
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) return { title: 'Policies' };
  return {
    title: `Policies & Ethics — ${journal.acronym}`,
    description: `Editorial policies, publication ethics, peer review standards, and compliance guidelines for ${journal.name}.`,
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

  const seen = new Set<string>();
  const policyPages = pages
    .filter((p) => p.isVisibleInNav && isPolicyOrEthicsPage(p))
    .filter((p) => {
      const k = p.baseSlug.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

  return (
    <div>
      <JournalSubNav journal={journal} active="policies" />
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-8 border-b border-[#E5E5E5] pb-4">
          <h2 className="font-display text-2xl font-medium text-[#050505] sm:text-3xl">
            Policies &amp; Ethics — {journal.acronym}
          </h2>
          <p className="mt-1.5 font-body text-sm text-[#525252]">
            Editorial policies, publication ethics, peer review standards, and compliance guidelines for {journal.name}.
          </p>
        </div>

        {policyPages.length === 0 ? (
          <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-10 text-center">
            <FileText className="mx-auto h-8 w-8 text-[#050505]" aria-hidden="true" />
            <p className="mt-3 font-body text-sm text-[#525252]">
              No policy or ethics pages have been published for this journal yet.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {policyPages.map((p) => {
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
                      {p.category}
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
                    Read Policy <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
