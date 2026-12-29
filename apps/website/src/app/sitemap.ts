import type { MetadataRoute } from 'next';
import { getPublicPageHref } from '@ijfma/shared-types';
import { getSitemapData, SITE_URL } from '@/lib/api';

export const dynamic = 'force-dynamic';

type ChangeFrequency = MetadataRoute.Sitemap[number]['changeFrequency'];
type RouteSpec = [path: string, changeFrequency: ChangeFrequency, priority: number];

const STATIC_ROUTES: RouteSpec[] = [
  ['/', 'daily', 1.0],
  ['/about', 'monthly', 0.9],
  ['/journals', 'daily', 0.95],
  ['/journals/compare', 'weekly', 0.7],
  ['/initiatives', 'weekly', 0.8],
  ['/blogs', 'daily', 0.85],
  ['/calls-for-papers', 'daily', 0.85],
  ['/special-issues', 'weekly', 0.8],
  ['/articles', 'daily', 0.85],
  ['/news', 'weekly', 0.7],
  ['/contact', 'monthly', 0.7],
];

const JOURNAL_ROUTES: RouteSpec[] = [
  ['', 'weekly', 0.9],
  ['/about', 'monthly', 0.75],
  ['/aim-and-scope', 'monthly', 0.75],
  ['/editorial-board', 'monthly', 0.75],
  ['/current-issue', 'weekly', 0.8],
  ['/archives', 'weekly', 0.75],
  ['/articles', 'daily', 0.8],
  ['/author-guidelines', 'monthly', 0.7],
  ['/policies', 'weekly', 0.7],
  ['/apc', 'monthly', 0.65],
  ['/submission', 'monthly', 0.75],
  ['/contact', 'monthly', 0.6],
];

function entry([path, changeFrequency, priority]: RouteSpec, updatedAt?: string): MetadataRoute.Sitemap[number] {
  return {
    url: `${SITE_URL}${path}`,
    changeFrequency,
    priority,
    ...(updatedAt ? { lastModified: new Date(updatedAt) } : {}),
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { issues, articles, pages, blogs, specialIssues, journals } = await getSitemapData();

  return [
    ...STATIC_ROUTES.map((route) => entry(route)),
    ...pages.map((page) => entry([getPublicPageHref(page.slug), 'monthly', 0.6], page.updatedAt)),
    ...journals.flatMap((journal) => {
      const base = `/journals/${journal.slug}`;
      return [
        ...JOURNAL_ROUTES.map(([path, frequency, priority]) =>
          entry([`${base}${path}`, frequency, priority], journal.updatedAt),
        ),
        ...journal.pages.map((page) =>
          entry([`${base}${page.isCustom ? '' : '/policies'}/${page.slug}`, 'monthly', 0.65], page.updatedAt),
        ),
      ];
    }),
    ...blogs.map((post) => entry([`/blogs/${post.slug}`, 'weekly', 0.8], post.updatedAt)),
    ...articles.map((article) => entry([`/article/${article.slug}`, 'monthly', 0.85], article.updatedAt)),
    ...issues.map((issue) => entry([`/issue/${issue.slug}`, 'monthly', 0.7], issue.updatedAt)),
    ...specialIssues.map((item) => entry([`/special-issues/${item.slug}`, 'weekly', 0.7], item.updatedAt)),
  ];
}
