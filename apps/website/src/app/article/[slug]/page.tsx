import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getArticleBySlug, getJournalSettings, SITE_URL } from '@/lib/api';
import { publicationIdentity } from '@/lib/publication-identity';
import { safeHttpUrl } from '@/lib/urls';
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

  const identity = publicationIdentity(article.journal, settings);
  const other: Record<string, string | string[]> = {
    citation_title: article.title,
    citation_journal_title: identity.name,
    citation_journal_abbrev: article.journal?.standardAbbreviation ?? identity.abbreviation,
    // Google Scholar reads one `citation_author` tag per author.
    citation_author: article.authors.map((a) => a.fullName),
  };
  if (article.publicationDate) {
    other.citation_publication_date = article.publicationDate.slice(0, 10);
  }
  if (article.volumeNumber != null) other.citation_volume = String(article.volumeNumber);
  if (article.issueNumber != null) other.citation_issue = String(article.issueNumber);
  if (article.doi) other.citation_doi = article.doi;
  const pdfUrl = safeHttpUrl(article.pdfUrl);
  if (pdfUrl) other.citation_pdf_url = pdfUrl;
  if (article.keywords.length > 0) other.citation_keywords = article.keywords.join('; ');
  const issn = identity.issnOnline ?? identity.issnPrint;
  if (issn) other.citation_issn = issn;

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
