import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getArticleBySlug, getJournalSettings, SITE_URL } from '@/lib/api';
import { ArticleDetailView } from '@/components/ArticleDetailView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [article, settings] = await Promise.all([
    getArticleBySlug(slug),
    getJournalSettings(),
  ]);
  if (!article) return { title: 'Article Not Found' };

  const other: Record<string, string | string[]> = {
    citation_title: article.title,
    citation_journal_title: settings.journalName,
    citation_authors: article.authors.map((a) => a.fullName),
  };
  if (article.publicationDate) {
    other.citation_publication_date = article.publicationDate.slice(0, 10);
  }
  if (article.volumeNumber != null) other.citation_volume = String(article.volumeNumber);
  if (article.issueNumber != null) other.citation_issue = String(article.issueNumber);
  if (article.doi) other.citation_doi = article.doi;
  if (article.pdfUrl) other.citation_pdf_url = article.pdfUrl;
  if (article.keywords.length > 0) other.citation_keywords = article.keywords.join('; ');
  if (settings.issnOnline) other.citation_issn = settings.issnOnline;

  return {
    title: article.title,
    description: article.abstract.slice(0, 160),
    alternates: { canonical: `${SITE_URL}/article/${article.slug}` },
    openGraph: {
      type: 'article',
      title: article.title,
      description: article.abstract.slice(0, 200),
      url: `${SITE_URL}/article/${article.slug}`,
      publishedTime: article.publicationDate ?? undefined,
      authors: article.authors.map((a) => a.fullName),
    },
    other,
  };
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [settings, article] = await Promise.all([
    getJournalSettings(),
    getArticleBySlug(slug),
  ]);
  if (!article) notFound();

  return <ArticleDetailView article={article} settings={settings} />;
}
