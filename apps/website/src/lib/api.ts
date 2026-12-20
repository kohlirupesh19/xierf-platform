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
  type PublicPageNavItem,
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

async function apiGet<T>(
  path: string,
  _tags: string[] = [],
  _options: { noStore?: boolean } = {},
): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE}/api/public${path}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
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
  }>(`/issues${qs ? `?${qs}` : ''}`, ['issues']);
  return (
    res ?? {
      data: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1, availableYears: [] },
    }
  );
}

export async function getIssueBySlug(slug: string): Promise<PublicIssueDetail | null> {
  return apiGet<PublicIssueDetail>(`/issues/${encodeURIComponent(slug)}`, ['issues']);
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
  }>(`/articles${qs ? `?${qs}` : ''}`, ['articles']);
  return res ?? { data: [], meta: { total: 0, page: 1, limit: 12, totalPages: 1 } };
}

export async function getArticleBySlug(slug: string): Promise<PublicArticleDetail | null> {
  return apiGet<PublicArticleDetail>(`/articles/${encodeURIComponent(slug)}`, ['articles']);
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

export async function listPublishedPages(): Promise<PublicPageNavItem[]> {
  const res = await apiGet<{ data: PublicPageNavItem[] }>('/pages', ['pages']);
  return res?.data ?? [];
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
  | null
> {
  return apiGet(`/preview?token=${encodeURIComponent(token)}`, [], { noStore: true });
}

export async function getSitemapData(): Promise<{
  issues: Array<{ slug: string; updatedAt: string }>;
  articles: Array<{ slug: string; updatedAt: string }>;
  pages: Array<{ slug: string; updatedAt: string }>;
}> {
  const res = await apiGet<{
    issues: Array<{ slug: string; updatedAt: string }>;
    articles: Array<{ slug: string; updatedAt: string }>;
    pages: Array<{ slug: string; updatedAt: string }>;
  }>('/sitemap-data', ['issues', 'articles', 'pages']);
  return res ?? { issues: [], articles: [], pages: [] };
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
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/**
 * Converts a configured submission target (email address, mailto:, or http(s) URL)
 * into a safe href + display metadata.
 */
export function resolveSubmissionTarget(
  raw: string | null | undefined,
  journalLabel?: string,
): { href: string; isEmail: boolean; email: string | null } | null {
  const val = raw?.trim();
  if (!val) return null;

  const subject = encodeURIComponent(
    journalLabel ? `Manuscript Submission — ${journalLabel}` : 'Manuscript Submission',
  );

  if (val.toLowerCase().startsWith('mailto:')) {
    const email = val.slice(7).split('?')[0].trim();
    return {
      href: val.includes('?') ? val : `mailto:${email}?subject=${subject}`,
      isEmail: true,
      email: email || null,
    };
  }

  if (val.includes('@') && !val.includes('://')) {
    return {
      href: `mailto:${val}?subject=${subject}`,
      isEmail: true,
      email: val,
    };
  }

  return { href: val, isEmail: false, email: null };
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
  }>(`/journals${qs.toString() ? `?${qs.toString()}` : ''}`, ['journals']);
  return (
    res ?? {
      data: [],
      meta: { total: 0, page: 1, limit: 24, totalPages: 1, facets: { disciplines: [], publishingModels: [], frequencies: [] } },
    }
  );
}

export async function getPublicJournal(slug: string): Promise<PublicJournalDetail | null> {
  return apiGet<PublicJournalDetail>(`/journals/${encodeURIComponent(slug)}`, ['journals']);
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
  return apiGet<PublicMainSitePolicy>(`/main-website/policies/${encodeURIComponent(slug)}`, ['pages']);
}

export async function listPublishedBlogs(limit = 24): Promise<PublicBlogSummary[]> {
  const res = await apiGet<{ data: PublicBlogSummary[] }>(`/blogs?limit=${limit}`, ['blogs']);
  return res?.data ?? [];
}

export async function getBlogBySlug(slug: string): Promise<PublicBlogDetail | null> {
  return apiGet<PublicBlogDetail>(`/blogs/${encodeURIComponent(slug)}`, ['blogs']);
}
