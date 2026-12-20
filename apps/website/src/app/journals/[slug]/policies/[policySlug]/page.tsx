import { notFound } from 'next/navigation';
import { getJournalPolicyPage, getPublicJournal } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalPolicyDetailPage({
  params,
}: {
  params: Promise<{ slug: string; policySlug: string }>;
}) {
  const { slug, policySlug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();
  const page = await getJournalPolicyPage(slug, policySlug);
  if (!page) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="ethics" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">{page.title}</h2>
          <div className="academic-prose mt-4" dangerouslySetInnerHTML={{ __html: sanitizeHtml(page.contentHtml) }} />
        </div>
      </div>
    </div>
  );
}
