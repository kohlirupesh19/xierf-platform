import { notFound } from 'next/navigation';
import { getJournalArticles, getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';
import { ArticleListItem } from '@/components/ArticleListItem';

export const dynamic = 'force-dynamic';

export default async function JournalArticlesPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();
  const articles = await getJournalArticles(slug, 50);

  return (
    <div>
      <JournalSubNav journal={journal} active="articles" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {articles.length === 0 ? (
          <div className="rounded border border-border-hairline bg-surface p-10 text-center">
            <p className="font-body text-base text-ink-muted">No articles are currently available.</p>
          </div>
        ) : (
          <div className="divide-y divide-border-hairline">
            {articles.map((a) => (
              <ArticleListItem key={a.id} article={a} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
