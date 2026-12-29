import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ExternalLink,
  FileText,
  Megaphone,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import { ANNOUNCEMENT_TYPE_LABELS } from '@ijfma/shared-types';
import {
  formatDate,
  getAnnouncements,
  getPublisher,
  listCallsForPapers,
  listPublicJournals,
  listPublishedArticles,
  listPublishedBlogs,
  listSpecialIssues,
} from '@/lib/api';
import { safeHref } from '@/lib/urls';
import { ArticleListItem } from '@/components/ArticleListItem';
import { AnnouncementImage } from '@/components/AnnouncementImage';

export const dynamic = 'force-dynamic';

export default async function XierfHomePage() {
  const [publisher, journalsRes, latestArticles, calls, specialIssues, announcements, latestBlogs] =
    await Promise.all([
      getPublisher(),
      listPublicJournals({ limit: '16' }),
      listPublishedArticles({ limit: '6' }),
      listCallsForPapers(),
      listSpecialIssues(),
      getAnnouncements(4),
      listPublishedBlogs(3),
    ]);

  const stats = publisher?.stats ?? {
    publicJournals: journalsRes.data.length,
    publishedIssues: 0,
    publishedArticles: latestArticles.data.length,
    activeCalls: calls.length,
  };

  return (
    <div className="bg-[#FFFFFF] text-[#050505]">
      {/* 1. Light Atomato 2-Column Hero */}
      <section className="relative overflow-hidden border-b border-[#E5E5E5] bg-[#FFFFFF]">
        {/* Subtle neon-lime ambient halo behind floating cards */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 top-10 h-[420px] w-[420px] rounded-full bg-[#D8FD34]/30 blur-[110px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/4 top-1/2 h-[260px] w-[260px] rounded-full bg-[#D8FD34]/20 blur-[100px]"
        />

        <div className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-24">
          {/* Left column: Display headline, search, pill CTAs */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#050505]/15 bg-[#F6F6F6] px-4 py-1.5 font-sans text-[12px] font-medium uppercase tracking-[0.04em] text-[#050505]">
              <span className="h-2 w-2 rounded-full bg-[#D8FD34] ring-1 ring-[#050505]" aria-hidden="true" />
              <span>XIERF &middot; Academic Publishing Platform</span>
            </div>

            <h1 className="font-display text-[32px] font-medium leading-[1.3] tracking-normal text-[#050505] sm:text-[48px] lg:text-[60px]">
              {/* Above the highlight, whose background would otherwise cover the tail of the "g". */}
              <span className="relative z-10">Advancing</span>{' '}
              <span className="rounded-[8px] bg-[#D8FD34] px-2 box-decoration-clone">Computation,</span>{' '}
              Science, and Knowledge
            </h1>

            <p className="font-sans text-[13px] font-semibold tracking-[0.02em] text-[#525252]">
              <span className="text-[#050505]">XIERF</span> — Excellence, Innovation, Education, Research and Future
            </p>

            <p className="max-w-xl font-body text-[18px] leading-[28px] text-[#404040]">
              {publisher?.tagline ||
                'Independent peer-reviewed publishing across artificial intelligence, cyber resilience, engineering, biosciences, sustainability, law, education, and mathematics.'}
            </p>

            {/* Pill Discovery Search */}
            <form
              action="/search"
              method="GET"
              className="flex max-w-xl flex-col gap-3 pt-1 sm:flex-row sm:items-center"
            >
              <div className="relative flex-1">
                <label htmlFor="xierf-search" className="sr-only">
                  Search articles, authors, keywords, or DOI
                </label>
                <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525252]" aria-hidden="true" />
                <input
                  id="xierf-search"
                  name="q"
                  type="search"
                  placeholder="Search articles, authors, keywords, or DOI…"
                  className="atomato-input h-[44px] w-full pl-11 pr-4"
                />
              </div>
              <button type="submit" className="atomato-btn-primary h-[44px] w-full shrink-0 sm:w-auto">
                Search
              </button>
            </form>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/journals" className="atomato-btn-primary w-full sm:w-auto">
                <span>Browse Journals</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/journals/compare" className="atomato-btn-secondary w-full sm:w-auto">
                <Scale className="h-4 w-4" aria-hidden="true" />
                <span>Compare Journals</span>
              </Link>
            </div>
          </div>

          {/* Right column: Floating light Atomato card stack (live dynamic stats only) */}
          <div className="lg:col-span-5">
            <div className="space-y-4">
              <div className="atomato-card">
                <div className="flex items-center justify-between border-b border-[#E5E5E5] pb-2.5">
                  <span className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                    Platform Index
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D8FD34] px-2.5 py-0.5 font-sans text-[11px] font-bold text-[#050505] ring-1 ring-[#050505]/20">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#050505]" aria-hidden="true" />
                    Live
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-[8px] bg-[#F7F7F7] p-3">
                    <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">
                      Active Journals
                    </dt>
                    <dd className="mt-1 font-display text-[26px] font-medium leading-none text-[#050505] sm:text-[32px]">
                      {stats.publicJournals}
                    </dd>
                  </div>
                  <div className="rounded-[8px] bg-[#F7F7F7] p-3">
                    <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">
                      Published Issues
                    </dt>
                    <dd className="mt-1 font-display text-[26px] font-medium leading-none text-[#050505] sm:text-[32px]">
                      {stats.publishedIssues}
                    </dd>
                  </div>
                  <div className="rounded-[8px] bg-[#F7F7F7] p-3">
                    <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">
                      Published Articles
                    </dt>
                    <dd className="mt-1 font-display text-[26px] font-medium leading-none text-[#050505] sm:text-[32px]">
                      {stats.publishedArticles}
                    </dd>
                  </div>
                  <div className="rounded-[8px] bg-[#050505] p-3 text-[#FFFFFF]">
                    <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#D8FD34]">
                      Active Calls
                    </dt>
                    <dd className="mt-1 font-display text-[26px] font-medium leading-none text-[#FFFFFF] sm:text-[32px]">
                      {stats.activeCalls}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="atomato-card flex items-center justify-between gap-3 sm:ml-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#050505] text-[#D8FD34]">
                    <BookOpen className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-sans text-[14px] font-bold text-[#050505]">
                      Open Publishing Portfolio
                    </p>
                    <p className="font-sans text-[12px] text-[#525252]">
                      Explore peer-reviewed journals &amp; special issues
                    </p>
                  </div>
                </div>
                <Link
                  href="/calls-for-papers"
                  className="shrink-0 rounded-full bg-[#050505] px-3 py-1.5 font-sans text-[11px] font-bold text-[#D8FD34] transition-colors hover:bg-[#303030]"
                >
                  View Calls
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* XIERF Identity Strip */}
      <section aria-label="XIERF Identity" className="border-b border-[#E5E5E5] bg-[#F7F7F7]">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-5 sm:px-6 md:flex-row md:items-center lg:px-8">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 font-sans text-[13px] text-[#404040]">
            {[
              { letter: 'X', word: 'Excellence' },
              { letter: 'I', word: 'Innovation' },
              { letter: 'E', word: 'Education' },
              { letter: 'R', word: 'Research' },
              { letter: 'F', word: 'Future' },
            ].map((item) => (
              <span key={item.letter} className="inline-flex items-center gap-1.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#050505] font-display text-[12px] font-bold text-[#D8FD34]">
                  {item.letter}
                </span>
                <span className="font-medium text-[#050505]">{item.word}</span>
              </span>
            ))}
          </div>
          <p className="font-sans text-[12px] font-medium text-[#525252]">
            Publisher:{' '}
            <strong className="font-semibold text-[#050505]">Xilvora Ink Pvt Ltd</strong>
          </p>
        </div>
      </section>

      {/* 2. Latest Articles */}
      <section aria-labelledby="latest-articles-heading" className="border-b border-[#E5E5E5] bg-[#FFFFFF] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#5F7200]">
                Recently Published
              </p>
              <h2 id="latest-articles-heading" className="mt-1 font-display text-[36px] font-medium leading-[1.15] text-[#050505] sm:text-[48px] sm:leading-[55.2px]">
                Latest Articles
              </h2>
            </div>
            <Link href="/articles" className="atomato-btn-link">
              <span>View All Articles</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {latestArticles.data.length > 0 ? (
            <div className="atomato-card divide-y divide-[#E5E5E5] p-5 sm:p-7">
              {latestArticles.data.map((article) => (
                <ArticleListItem key={article.id} article={article} />
              ))}
            </div>
          ) : (
            <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-12 text-center">
              <FileText className="mx-auto h-7 w-7 text-[#050505]" aria-hidden="true" />
              <p className="mt-3 font-body text-[16px] text-[#525252]">
                No articles are currently available.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 3. Call For Papers */}
      <section aria-labelledby="cfp-heading" className="border-b border-[#E5E5E5] bg-[#F7F7F7] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#5F7200]">
                Open Submissions
              </p>
              <h2 id="cfp-heading" className="mt-1 font-display text-[36px] font-medium leading-[1.15] text-[#050505] sm:text-[48px] sm:leading-[55.2px]">
                Call For Papers
              </h2>
            </div>
            <Link href="/calls-for-papers" className="atomato-btn-link">
              <span>All Calls</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {calls.length > 0 ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
              {calls.slice(0, 6).map((call) => (
                <article key={call.id} className="atomato-card flex flex-col justify-between p-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.04em]">
                      <span className="rounded-full bg-[#050505] px-2.5 py-0.5 text-[#D8FD34]">
                        {call.journal?.acronym || 'XIERF'}
                      </span>
                      {call.submissionDeadline && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#FF3B30]/10 px-2.5 py-0.5 text-[#FF3B30]">
                          <Calendar className="h-3 w-3" aria-hidden="true" />
                          {formatDate(call.submissionDeadline)}
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-[20px] font-medium leading-snug text-[#050505]">
                      {call.title}
                    </h3>
                    {call.description && (
                      <p className="font-body text-[14px] leading-[21px] text-[#404040] line-clamp-3">
                        {call.description}
                      </p>
                    )}
                  </div>
                  {safeHref(call.submissionUrl) && (
                    <a
                      href={safeHref(call.submissionUrl) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex h-[38px] w-fit items-center gap-1.5 rounded-full bg-[#D8FD34] px-5 font-sans text-[12px] font-bold text-[#050505] ring-1 ring-[#050505] transition-transform hover:-translate-y-0.5"
                    >
                      Submit Manuscript <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-[12px] border border-[#E5E5E5] bg-[#FFFFFF] p-10 text-center">
              <Megaphone className="mx-auto h-7 w-7 text-[#050505]" aria-hidden="true" />
              <p className="mt-3 font-body text-[14px] text-[#525252]">
                No active calls for papers at this time. Thematic calls published by XIERF journals will appear here automatically.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 4. Journals Showcase */}
      <section aria-labelledby="journals-heading" className="border-b border-[#E5E5E5] bg-[#FFFFFF] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#5F7200]">
                Portfolio
              </p>
              <h2 id="journals-heading" className="mt-1 font-display text-[36px] font-medium leading-[1.15] text-[#050505] sm:text-[48px] sm:leading-[55.2px]">
                Journals
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-5 font-sans text-[14px]">
              <Link href="/journals/compare" className="atomato-btn-secondary">
                <Scale className="h-4 w-4" aria-hidden="true" />
                <span>Compare Journals</span>
              </Link>
              <Link href="/journals" className="atomato-btn-link">
                <span>Browse All</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {journalsRes.data.length > 0 ? (
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {journalsRes.data.map((j) => (
                <Link
                  key={j.id}
                  href={`/journals/${j.slug}`}
                  className="atomato-card group flex flex-col justify-between overflow-hidden p-0 transition-all hover:-translate-y-1 hover:border-[#050505] hover:shadow-[0_14px_34px_rgba(5,5,5,0.1)]"
                >
                  <div>
                    {j.coverImageUrl ? (
                      <img
                        src={j.coverImageUrl}
                        alt={`${j.name} cover`}
                        loading="lazy"
                        className="aspect-[3/4] w-full border-b border-[#E5E5E5] object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[3/4] flex-col justify-between border-b border-[#E5E5E5] bg-[#050505] p-6 text-white">
                        <span className="w-fit rounded-full bg-[#D8FD34] px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                          {j.acronym}
                        </span>
                        <p className="font-display text-[20px] font-medium leading-snug text-white line-clamp-4">
                          {j.name}
                        </p>
                        <span className="font-sans text-[11px] uppercase tracking-[0.04em] text-[#D4D4D4]">
                          {j.standardAbbreviation}
                        </span>
                      </div>
                    )}
                    <div className="p-[14px]">
                      <h3 className="font-display text-[17px] font-medium leading-snug text-[#050505] group-hover:underline line-clamp-2">
                        {j.name}
                      </h3>
                      <p className="mt-1 font-sans text-[12px] text-[#525252]">
                        {j.issnOnline ? `e-ISSN ${j.issnOnline}` : j.publicationFrequency || j.acronym}
                      </p>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-12 text-center">
              <BookOpen className="mx-auto h-8 w-8 text-[#050505]" aria-hidden="true" />
              <p className="mt-3 font-display text-[24px] font-medium text-[#050505]">
                No journals are publicly published yet.
              </p>
              <p className="mx-auto mt-2 max-w-xl font-body text-[14px] text-[#525252]">
                Publish journal profiles from the XIERF Management Console and they will appear here automatically with their cover pages and links.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* 5. Propose a Special Issue (high-contrast dark accent banner inside light site) */}
      <section aria-labelledby="propose-si-heading" className="border-b border-[#E5E5E5] bg-[#F7F7F7] py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[20px] bg-[#050505] p-8 text-[#FFFFFF] shadow-[0_18px_40px_rgba(5,5,5,0.16)] sm:p-12">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-8">
                <p className="inline-flex items-center gap-1.5 rounded-full bg-[#D8FD34] px-3 py-1 font-sans text-[11px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Guest Editors &amp; Research Communities
                </p>
                <h2 id="propose-si-heading" className="font-display text-[28px] font-medium leading-[1.15] text-[#FFFFFF] sm:text-[40px] lg:text-[48px] lg:leading-[55.2px]">
                  Propose a Special Issue
                </h2>
                <p className="max-w-2xl font-body text-[18px] leading-[28px] text-[#F6F6F6]/85">
                  Lead a curated collection of peer-reviewed research on an emerging theme across any XIERF journal. Explore active special issues or contact the editorial office with your proposal.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-4 lg:justify-end">
                <Link href="/special-issues" className="atomato-btn-primary">
                  Special Issues ({specialIssues.length})
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex h-[42px] items-center justify-center rounded-full border border-[#525252] px-[30px] font-sans text-[14px] font-bold text-[#FFFFFF] transition-colors hover:border-[#D8FD34] hover:text-[#D8FD34]"
                >
                  Contact Office
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Latest Blogs (when present) */}
      {latestBlogs.length > 0 && (
        <section aria-labelledby="latest-blogs-heading" className="border-b border-[#E5E5E5] bg-[#FFFFFF] py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#5F7200]">
                  Insights &amp; Updates
                </p>
                <h2 id="latest-blogs-heading" className="mt-1 font-display text-[36px] font-medium leading-[1.15] text-[#050505] sm:text-[48px] sm:leading-[55.2px]">
                  Latest XIERF Blogs
                </h2>
              </div>
              <Link href="/blogs" className="atomato-btn-link">
                <span>View All Blogs</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {latestBlogs.map((post) => (
                <Link
                  key={post.id}
                  href={`/blogs/${post.slug}`}
                  className="atomato-card group flex flex-col justify-between overflow-hidden p-0 transition hover:-translate-y-0.5 hover:border-[#050505]"
                >
                  <div>
                    {post.coverImageUrl && (
                      <img
                        src={post.coverImageUrl}
                        alt={post.title}
                        loading="lazy"
                        className="aspect-[16/9] w-full border-b border-[#E5E5E5] object-cover"
                      />
                    )}
                    <div className="space-y-2 p-5">
                      <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.04em]">
                        {post.category && (
                          <span className="rounded-full bg-[#050505] px-2.5 py-0.5 text-[#D8FD34]">
                            {post.category}
                          </span>
                        )}
                        <span className="text-[#525252]">{formatDate(post.publishedAt)}</span>
                      </div>
                      <h3 className="font-display text-lg font-medium leading-snug text-[#050505] group-hover:underline">
                        {post.title}
                      </h3>
                      {post.excerpt && (
                        <p className="font-body text-sm text-[#525252] line-clamp-3">{post.excerpt}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-[#F0F0F0] px-5 py-3 font-sans text-xs">
                    <span className="text-[#525252]">{post.authorName || 'XIERF Team'}</span>
                    <span className="inline-flex items-center gap-1 font-bold text-[#050505]">
                      Read <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 7. News & Events (when present) */}
      {announcements.length > 0 && (
        <section className="bg-[#FFFFFF] py-20 lg:py-24">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-8 flex items-end justify-between gap-4">
              <h2 className="font-display text-[36px] font-medium text-[#050505] sm:text-[48px]">
                News &amp; Events
              </h2>
              <Link href="/news" className="atomato-btn-link">
                <span>View All</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
              {announcements.map((item) => (
                <article key={item.id} className="atomato-card">
                  <AnnouncementImage imageUrl={item.imageUrl} title={item.title} />
                  <p className="mt-2 inline-block rounded-full bg-[#050505] px-2.5 py-0.5 font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#D8FD34]">
                    {ANNOUNCEMENT_TYPE_LABELS[item.type] || item.type}
                  </p>
                  <h3 className="mt-2 font-display text-[18px] font-medium text-[#050505]">
                    {item.title}
                  </h3>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
