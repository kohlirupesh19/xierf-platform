import { notFound } from 'next/navigation';
import { getPublicJournal, listJournalPages } from '@/lib/api';
import { JournalSiteFooter } from '@/components/JournalSiteFooter';

export default async function JournalScopeLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [journal, pages] = await Promise.all([
    getPublicJournal(slug),
    listJournalPages(slug),
  ]);
  if (!journal) notFound();

  return (
    <div className="flex min-h-[calc(100vh-2.5rem)] flex-col">
      <div className="flex-1">{children}</div>
      <JournalSiteFooter journal={journal} pages={pages} />
    </div>
  );
}
