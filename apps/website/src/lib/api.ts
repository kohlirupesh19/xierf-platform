import {
  JOURNAL_IDENTITY,
  type JournalSettingsPublic,
  type PublicAnnouncement,
  type PublicArticleDetail,
  type PublicArticleSummary,
  type PublicEditorialMember,
  type PublicIssueDetail,
  type PublicIssueSummary,
  type PublicPage,
} from '@ijfma/shared-types';

const API_BASE = (
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000'
).replace(/\/$/, '');

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);

export const DEFAULT_JOURNAL_SETTINGS: JournalSettingsPublic = {
  journalName: JOURNAL_IDENTITY.name,
  journalAbbreviation: JOURNAL_IDENTITY.abbreviation,
  tagline: JOURNAL_IDENTITY.tagline,
  logoUrl: null,
  faviconUrl: null,
  journalEmail: null,
  editorialEmail: null,
  technicalEmail: null,
  institutionalAddress: null,
  websiteUrl: SITE_URL,
  googleFormUrl: null,
  issnPrint: null,
  issnOnline: null,
  publisherName: 'Xilvora Ink Pvt Ltd',
  indexingInfo: null,
  publicationFrequency: JOURNAL_IDENTITY.frequency,
  language: JOURNAL_IDENTITY.language,
  peerReviewModel: JOURNAL_IDENTITY.peerReviewModel,
  openAccessStatement:
    'IJFMA is an international, peer-reviewed, open-access scholarly journal providing immediate free online access to published research.',
  copyrightStatement:
    'Copyright and open-access licensing terms are displayed clearly on every published article.',
  licenseName: 'Creative Commons Attribution 4.0 International (CC BY 4.0)',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  apcSubmissionFee: null,
  apcAmount: null,
  apcCurrency: null,
  apcWaiverPolicy: null,
  apcDiscountPolicy: null,
  apcRefundPolicy: null,
  apcPaymentInstructions: null,
  apcFinalized: false,
  specialIssuesEnabled: false,
  socialLinks: {},
  footerDescription:
    'International peer-reviewed open-access journal publishing original contributions in frontier AI models, autonomous intelligent agents, advanced machine learning, and next-generation computational systems.',
  seoDefaultTitle: 'International Journal of Frontier Models and Agents (IJFMA)',
  seoDefaultDescription: JOURNAL_IDENTITY.tagline,
};

const REQUEST_TIMEOUT_MS = 8_000;
/** Upper bound on staleness; the API also clears these tags as soon as an editor publishes a change. */
const CACHE_SECONDS = 300;

export const CACHE_TAGS = [
  'announcements',
  'articles',
  'blogs',
  'calls',
  'editorial',
  'issues',
  'journal-settings',
  'journals',
  'pages',
  'publisher',
  'special-issues',
] as const;
export type CacheTag = (typeof CACHE_TAGS)[number];

interface ApiGetOptions {
  /** For private or free-text requests, whose endless variations would fill the cache. */
  noStore?: boolean;
  /** Fail the page instead of showing "not found" when the API is unreachable. */
  required?: boolean;
}

async function apiGet<T>(path: string, tags: CacheTag[], options: ApiGetOptions = {}): Promise<T | null> {
  let failure: string;
  try {
    const res = await fetch(`${API_BASE}/api/public${path}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...(options.noStore ? { cache: 'no-store' as const } : { next: { tags, revalidate: CACHE_SECONDS } }),
    });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 404) return null;
    failure = `HTTP ${res.status}`;
  } catch (error) {
    failure = error instanceof Error ? error.message : 'request failed';
  }
  // Query strings can hold preview tokens and search text, so only the path is logged.
  const message = `Public API request ${path.split('?')[0]} failed: ${failure}`;
  if (options.required) throw new Error(message);
  console.error(message);
  return null;
}

export async function getJournalSettings(): Promise<JournalSettingsPublic> {
  const data = await apiGet<JournalSettingsPublic>('/journal', ['journal-settings']);
  return data ?? DEFAULT_JOURNAL_SETTINGS;
}

export async function getCurrentIssue(): Promise<PublicIssueDetail | null> {
  const res = await apiGet<{ issue: PublicIssueDetail | null }>('/issues/current', ['issues']);
  return res?.issue ?? null;
}

export async function listPublishedIssues(params: {
  year?: string;
  volume?: string;
  issue?: string;
  special?: string;
  q?: string;
  page?: string;
  limit?: string;
} = {}): Promise<{
  data: PublicIssueSummary[];
  meta: { total: number; page: number; limit: number; totalPages: number; availableYears: number[] };
}> {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) sp.set(k, v);
  });
  const qs = sp.toString();
  const res = await apiGet<{
    data: PublicIssueSummary[];
    meta: { total: number; page: number; limit: number; totalPages: number; availableYears: number[] };
  }>(`/issues${qs ? `?${qs}` : ''}`, ['issues'], {
    noStore: Boolean(params.q || params.year || params.volume || params.issue),
  });
  return (
    res ?? {
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1, availableYears: [] },
    }
  );
}

export async function getIssueBySlug(slug: string): Promise<PublicIssueDetail | null> {
  return apiGet<PublicIssueDetail>(`/issues/${encodeURIComponent(slug)}`, ['issues'], { required: true });
}

export async function listPublishedArticles(params: {
  page?: string;
  limit?: string;
  category?: string;
  type?: string;
  year?: string;
} = {}): Promise<{
  data: PublicArticleSummary[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}> {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) sp.set(k, v);
  });
  const qs = sp.toString();
  const res = await apiGet<{
    data: PublicArticleSummary[];
    meta: { total: number; page: number; limit: number; totalPages: number };
  }>(`/articles${qs ? `?${qs}` : ''}`, ['articles'], {
    noStore: Boolean(params.category || params.type || params.year),
  });
  return res ?? { data: [], meta: { total: 0, page: 1, limit: 12, totalPages: 1 } };
}

export async function getArticleBySlug(slug: string): Promise<PublicArticleDetail | null> {
  return apiGet<PublicArticleDetail>(`/articles/${encodeURIComponent(slug)}`, ['articles'], { required: true });
}

export interface SearchArticlesResponse {
  data: PublicArticleSummary[];
  ok: boolean;
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    query: string;
    facets?: {
      years: number[];
      volumes: number[];
      types: string[];
      categories: string[];
    };
  };
}

export async function searchArticles(params: {
  q?: string;
  field?: string;
  year?: string;
  type?: string;
  category?: string;
  volume?: string;
  issue?: string;
  sort?: string;
  page?: string;
  limit?: string;
}): Promise<SearchArticlesResponse> {
  const sp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) sp.set(k, v);
  });
  const qs = sp.toString();
  const res = await apiGet<{
    data: PublicArticleSummary[];
    meta: SearchArticlesResponse['meta'];
  }>(`/search${qs ? `?${qs}` : ''}`, ['articles'], { noStore: true });

  if (!res) {
    return {
      ok: false,
      data: [],
      meta: { total: 0, page: 1, limit: 12, totalPages: 1, query: params.q || '' },
    };
  }
  return { ...res, ok: true };
}

export async function getEditorialBoard(): Promise<PublicEditorialMember[]> {
  const res = await apiGet<{ data: PublicEditorialMember[] }>('/editorial-board', ['editorial']);
  return res?.data ?? [];
}

export async function getPolicyPage(slug: string): Promise<PublicPage | null> {
  return apiGet<PublicPage>(`/pages/${encodeURIComponent(slug)}`, ['pages']);
}

export async function getAnnouncements(limit = 6): Promise<PublicAnnouncement[]> {
  const res = await apiGet<{ data: PublicAnnouncement[] }>(
    `/announcements?limit=${limit}`,
    ['announcements'],
  );
  return res?.data ?? [];
}

export async function getPreviewByToken(
  token: string,
): Promise<
  | { kind: 'issue'; status: string; issue: PublicIssueDetail }
  | { kind: 'article'; status: string; article: PublicArticleDetail }
  | { kind: 'journal'; status: string; journal: PublicJournalDetail }
  | null
> {
  return apiGet(`/preview?token=${encodeURIComponent(token)}`, [], { noStore: true });
}

interface SitemapItem {
  slug: string;
  updatedAt: string;
}

export interface SitemapData {
  issues: SitemapItem[];
  articles: SitemapItem[];
  pages: SitemapItem[];
  blogs: SitemapItem[];
  specialIssues: SitemapItem[];
  journals: Array<SitemapItem & { pages: Array<SitemapItem & { isCustom: boolean }> }>;
}

export async function getSitemapData(): Promise<SitemapData> {
  const res = await apiGet<SitemapData>('/sitemap-data', [
    'issues',
    'articles',
    'pages',
    'blogs',
    'journals',
    'special-issues',
  ]);
  return res ?? { issues: [], articles: [], pages: [], blogs: [], specialIssues: [], journals: [] };
}

export async function getRssData(): Promise<
  Array<{
    slug: string;
    title: string;
    abstract: string;
    pubDate: string;
    doi: string | null;
    authors: string[];
  }>
> {
  const res = await apiGet<{
    articles: Array<{
      slug: string;
      title: string;
      abstract: string;
      pubDate: string;
      doi: string | null;
      authors: string[];
    }>;
  }>('/rss-data', ['articles']);
  return res?.articles ?? [];
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      // Dates are stored at midnight UTC; a local time zone could show the day before.
      timeZone: 'UTC',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

// =========================================================
// MULTI-JOURNAL PUBLISHER PUBLIC API HELPERS
// =========================================================

import type {
  PublicCallForPapers,
  PublicJournalDetail,
  PublicJournalSummary,
  PublicPublisher,
  PublicSpecialIssue,
} from '@ijfma/shared-types';

export async function getPublisher(): Promise<PublicPublisher | null> {
  return apiGet<PublicPublisher>('/publisher', ['publisher']);
}

export async function listPublicJournals(params: Record<string, string | undefined> = {}): Promise<{
  data: PublicJournalSummary[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    facets: { disciplines: string[]; publishingModels: string[]; frequencies: string[] };
  };
}> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) qs.set(k, v);
  }
  const res = await apiGet<{
    data: PublicJournalSummary[];
    meta: {
      total: number;
      page: number;
      limit: number;
      totalPages: number;
      facets: { disciplines: string[]; publishingModels: string[]; frequencies: string[] };
    };
  }>(`/journals${qs.toString() ? `?${qs.toString()}` : ''}`, ['journals'], { noStore: Boolean(params.q) });
  return (
    res ?? {
      data: [],
      meta: { total: 0, page: 1, limit: 24, totalPages: 1, facets: { disciplines: [], publishingModels: [], frequencies: [] } },
    }
  );
}

export async function getPublicJournal(slug: string): Promise<PublicJournalDetail | null> {
  return apiGet<PublicJournalDetail>(`/journals/${encodeURIComponent(slug)}`, ['journals'], { required: true });
}

/** Every public journal in full, fetched in one request for the comparison table. */
export async function listJournalsForComparison(): Promise<PublicJournalDetail[]> {
  const res = await apiGet<{ data: PublicJournalDetail[] }>('/journals/compare', ['journals', 'issues', 'articles']);
  return res?.data ?? [];
}

export async function getJournalIssues(slug: string): Promise<PublicIssueSummary[]> {
  const res = await apiGet<{ data: PublicIssueSummary[] }>(`/journals/${encodeURIComponent(slug)}/issues`, ['issues', 'journals']);
  return res?.data ?? [];
}

export async function getJournalArticles(slug: string, limit = 20): Promise<PublicArticleSummary[]> {
  const res = await apiGet<{ data: PublicArticleSummary[] }>(
    `/journals/${encodeURIComponent(slug)}/articles?limit=${limit}`,
    ['articles', 'journals'],
  );
  return res?.data ?? [];
}

export async function getJournalBoard(slug: string): Promise<PublicEditorialMember[]> {
  const res = await apiGet<{ data: PublicEditorialMember[] }>(
    `/journals/${encodeURIComponent(slug)}/editorial-board`,
    ['editorial', 'journals'],
  );
  return res?.data ?? [];
}

export interface PublicJournalPageItem {
  baseSlug: string;
  title: string;
  category: string;
  summary: string | null;
  displayOrder: number;
  isVisibleInNav: boolean;
  showInFooter: boolean;
  showInSitemap: boolean;
  navigationGroup: string;
  isCustom: boolean;
  sourceType: 'override' | 'custom' | 'template';
  seoTitle: string | null;
  seoDescription: string | null;
  canonicalUrl: string | null;
  updatedAt: string;
}

export interface PublicJournalNavItem {
  id: string;
  label: string;
  itemType: string;
  url: string | null;
  pageSlug: string | null;
  parentId: string | null;
  displayOrder: number;
  isVisible: boolean;
  openInNewTab: boolean;
}

export interface PublicJournalFooterConfig {
  copyrightText?: string | null;
  customLinks?: Array<{ label: string; url: string; openInNewTab?: boolean }>;
}

export interface PublicJournalNavAssignedPage {
  id: string;
  label: string;
  baseSlug: string;
  displayOrder: number;
  isCustom: boolean;
}

export async function getJournalNavigation(slug: string): Promise<{
  items: PublicJournalNavItem[];
  pagesByHeading: Record<string, PublicJournalNavAssignedPage[]>;
  footerConfig: PublicJournalFooterConfig | null;
}> {
  const res = await apiGet<{
    items: PublicJournalNavItem[];
    pagesByHeading?: Record<string, PublicJournalNavAssignedPage[]>;
    footerConfig: PublicJournalFooterConfig | null;
  }>(`/journals/${encodeURIComponent(slug)}/navigation`, ['journals', 'pages']);
  return {
    items: res?.items ?? [],
    pagesByHeading: res?.pagesByHeading ?? {},
    footerConfig: res?.footerConfig ?? null,
  };
}

export async function listJournalPages(slug: string): Promise<PublicJournalPageItem[]> {
  const res = await apiGet<{ data: PublicJournalPageItem[] }>(
    `/journals/${encodeURIComponent(slug)}/pages`,
    ['pages', 'journals'],
  );
  return res?.data ?? [];
}

export async function getJournalPolicyPage(
  slug: string,
  pageSlug: string,
): Promise<(PublicPage & { baseSlug?: string; sourceType?: string; canonicalUrl?: string | null }) | null> {
  return apiGet<PublicPage & { baseSlug?: string; sourceType?: string; canonicalUrl?: string | null }>(
    `/journals/${encodeURIComponent(slug)}/pages/${encodeURIComponent(pageSlug)}`,
    ['pages', 'journals'],
    { required: true },
  );
}

export async function listCallsForPapers(journalSlug?: string): Promise<PublicCallForPapers[]> {
  const qs = journalSlug ? `?journal=${encodeURIComponent(journalSlug)}` : '';
  const res = await apiGet<{ data: PublicCallForPapers[] }>(`/calls-for-papers${qs}`, ['calls']);
  return res?.data ?? [];
}

export async function listSpecialIssues(journalSlug?: string): Promise<PublicSpecialIssue[]> {
  const qs = journalSlug ? `?journal=${encodeURIComponent(journalSlug)}` : '';
  const res = await apiGet<{ data: PublicSpecialIssue[] }>(`/special-issues${qs}`, ['special-issues']);
  return res?.data ?? [];
}

export async function getSpecialIssue(slug: string): Promise<PublicSpecialIssue | null> {
  return apiGet<PublicSpecialIssue>(`/special-issues/${encodeURIComponent(slug)}`, ['special-issues'], {
    required: true,
  });
}

// =========================================================
// XIERF BLOGS PUBLIC API HELPERS
// =========================================================

export interface PublicBlogSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  authorName: string | null;
  category: string | null;
  coverImageUrl: string | null;
  publishedAt: string;
  updatedAt: string;
}

export interface PublicBlogDetail extends PublicBlogSummary {
  contentHtml: string;
}

export interface PublicMainSitePolicy {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string | null;
  displayOrder: number;
  seoTitle: string | null;
  seoDescription: string | null;
  contentHtml?: string;
  updatedAt: string;
}

export async function listMainWebsitePolicies(): Promise<PublicMainSitePolicy[]> {
  const res = await apiGet<{ data: PublicMainSitePolicy[] }>('/main-website/policies', ['pages']);
  return res?.data ?? [];
}

export async function getMainWebsitePolicy(slug: string): Promise<PublicMainSitePolicy | null> {
  return apiGet<PublicMainSitePolicy>(`/main-website/policies/${encodeURIComponent(slug)}`, ['pages'], { required: true });
}

export async function listPublishedBlogs(limit = 24): Promise<PublicBlogSummary[]> {
  const res = await apiGet<{ data: PublicBlogSummary[] }>(`/blogs?limit=${limit}`, ['blogs']);
  return res?.data ?? [];
}

export async function getBlogBySlug(slug: string): Promise<PublicBlogDetail | null> {
  return apiGet<PublicBlogDetail>(`/blogs/${encodeURIComponent(slug)}`, ['blogs'], { required: true });
}
