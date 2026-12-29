import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { getJournalPolicyPage, getPublicJournal } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { safeHttpUrl } from '@/lib/urls';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; pageSlug: string }>;
}) {
  const { slug, pageSlug } = await params;
  const [journal, page] = await Promise.all([
    getPublicJournal(slug),
    getJournalPolicyPage(slug, pageSlug),
  ]);
  if (!journal || !page) return { title: 'Page Not Found' };
  const canonical = safeHttpUrl(page.canonicalUrl);
  return {
    title: page.seoTitle || `${page.title} — ${journal.acronym}`,
    description: page.seoDescription || page.summary || `${page.title} for ${journal.name}.`,
    alternates: canonical ? { canonical } : undefined,
  };
}

export default async function JournalCustomPage({
  params,
}: {
  params: Promise<{ slug: string; pageSlug: string }>;
}) {
  const { slug, pageSlug } = await params;
  const [journal, page] = await Promise.all([
    getPublicJournal(slug),
    getJournalPolicyPage(slug, pageSlug),
  ]);
  if (!journal || !page) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="custom" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <article className="rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <h2 className="font-display text-2xl font-medium text-[#050505] sm:text-3xl">
            {page.title}
          </h2>
          {page.summary && (
            <p className="mt-2 font-body text-base leading-relaxed text-[#525252]">
              {page.summary}
            </p>
          )}
          <div
            className="academic-prose mt-6 border-t border-[#E5E5E5] pt-6"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }}
          />
          <div className="mt-8 border-t border-[#E5E5E5] pt-5">
            <Link
              href={`/journals/${journal.slug}`}
              className="inline-flex items-center gap-2 font-sans text-xs font-bold text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4 hover:bg-[#D8FD34]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to {journal.acronym} Home</span>
            </Link>
          </div>
        </article>
      </div>
    </div>
  );
}
