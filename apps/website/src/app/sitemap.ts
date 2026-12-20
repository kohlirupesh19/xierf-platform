import type { MetadataRoute } from 'next';
import {
  listJournalPages,
  listPublicJournals,
  listPublishedArticles,
  listPublishedBlogs,
  listPublishedIssues,
  listPublishedPages,
  SITE_URL,
} from '@/lib/api';

export const dynamic = 'force-dynamic';

const JOURNAL_ONLY_POLICY_SLUGS = new Set([
  'about-the-journal',
  'journal-information',
  'editorial-board',
  'publication-ethics',
  'peer-review-policy',
  'plagiarism-policy',
  'research-integrity',
  'research-misconduct',
  'authorship-and-contributions',
  'conflict-of-interest',
  'retraction-and-corrections',
  'complaints-and-appeals',
  'ai-use-and-disclosure-policy',
  'data-availability-and-reproducibility',
  'human-and-animal-research-ethics',
  'informed-consent',
  'copyright-and-licensing',
  'open-access-policy',
  'author-guidelines',
  'manuscript-preparation',
  'publication-workflow',
  'faq',
]);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: 'daily', priority: 1.0 },
    { url: `${SITE_URL}/about`, lastModified: now, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${SITE_URL}/journals`, lastModified: now, changeFrequency: 'daily', priority: 0.95 },
    { url: `${SITE_URL}/journals/compare`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/initiatives`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/blogs`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/calls-for-papers`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/special-issues`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE_URL}/articles`, lastModified: now, changeFrequency: 'daily', priority: 0.85 },
    { url: `${SITE_URL}/news`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${SITE_URL}/contact`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
  ];

  const [journalsRes, blogs, articlesRes, issuesRes, pages] = await Promise.all([
    listPublicJournals({ limit: '100' }),
    listPublishedBlogs(100),
    listPublishedArticles({ limit: '200' }),
    listPublishedIssues({ limit: '100' }),
    listPublishedPages(),
  ]);

  const policyRoutes: MetadataRoute.Sitemap = pages
    .filter((p) => (p.category === 'POLICY' || p.category === 'GENERAL') && !JOURNAL_ONLY_POLICY_SLUGS.has(p.slug))
    .map((p) => ({
      url: `${SITE_URL}/policies/${p.slug}`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    }));

  const dynamicJournalPageArrays = await Promise.all(
    journalsRes.data.map(async (j) => {
      const jPages = await listJournalPages(j.slug);
      return jPages
        .filter((p) => p.showInSitemap !== false)
        .map((p) => ({
          url: p.isCustom
            ? `${SITE_URL}/journals/${j.slug}/${p.baseSlug}`
            : `${SITE_URL}/journals/${j.slug}/policies/${p.baseSlug}`,
          lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
          changeFrequency: 'monthly' as const,
          priority: 0.65,
        }));
    }),
  );

  const journalRoutes: MetadataRoute.Sitemap = journalsRes.data.flatMap((j) => [
    { url: `${SITE_URL}/journals/${j.slug}`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.9 },
    { url: `${SITE_URL}/journals/${j.slug}/about`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.75 },
    { url: `${SITE_URL}/journals/${j.slug}/aim-and-scope`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.75 },
    { url: `${SITE_URL}/journals/${j.slug}/editorial-board`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.75 },
    { url: `${SITE_URL}/journals/${j.slug}/current-issue`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.8 },
    { url: `${SITE_URL}/journals/${j.slug}/archives`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.75 },
    { url: `${SITE_URL}/journals/${j.slug}/articles`, lastModified: now, changeFrequency: 'daily' as const, priority: 0.8 },
    { url: `${SITE_URL}/journals/${j.slug}/author-guidelines`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.7 },
    { url: `${SITE_URL}/journals/${j.slug}/policies`, lastModified: now, changeFrequency: 'weekly' as const, priority: 0.7 },
    { url: `${SITE_URL}/journals/${j.slug}/apc`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.65 },
    { url: `${SITE_URL}/journals/${j.slug}/submission`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.75 },
    { url: `${SITE_URL}/journals/${j.slug}/contact`, lastModified: now, changeFrequency: 'monthly' as const, priority: 0.6 },
  ]).concat(dynamicJournalPageArrays.flat());

  const blogRoutes: MetadataRoute.Sitemap = blogs.map((post) => ({
    url: `${SITE_URL}/blogs/${post.slug}`,
    lastModified: post.publishedAt ? new Date(post.publishedAt) : now,
    changeFrequency: 'weekly',
    priority: 0.8,
  }));

  const articleRoutes: MetadataRoute.Sitemap = articlesRes.data.map((article) => ({
    url: `${SITE_URL}/article/${article.slug}`,
    lastModified: article.publicationDate ? new Date(article.publicationDate) : now,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  const issueRoutes: MetadataRoute.Sitemap = issuesRes.data.map((issue) => ({
    url: `${SITE_URL}/issue/${issue.slug}`,
    lastModified: issue.publicationDate ? new Date(issue.publicationDate) : now,
    changeFrequency: 'monthly',
    priority: 0.7,
  }));

  return [
    ...staticRoutes,
    ...policyRoutes,
    ...journalRoutes,
    ...blogRoutes,
    ...articleRoutes,
    ...issueRoutes,
  ];
}
