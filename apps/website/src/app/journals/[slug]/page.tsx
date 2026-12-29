import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, BookOpen, ExternalLink } from 'lucide-react';
import {
  formatDate,
  getJournalArticles,
  getJournalIssues,
  getPublicJournal,
  listCallsForPapers,
} from '@/lib/api';
import { safeHref } from '@/lib/urls';
import { JournalSubNav } from '@/components/JournalSubNav';
import { IssueCover } from '@/components/IssueCover';
import { ArticleListItem } from '@/components/ArticleListItem';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) return { title: 'Journal Not Found' };
  return {
    title: journal.seoTitle || `${journal.name} (${journal.acronym})`,
    description: journal.seoDescription || journal.shortDescription || journal.name,
  };
}

export default async function JournalHomePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  const [issues, articles, calls] = await Promise.all([
    getJournalIssues(slug),
    getJournalArticles(slug, 6),
    listCallsForPapers(slug),
  ]);
  const currentIssue = issues[0] ?? null;

  return (
    <div>
      <JournalSubNav journal={journal} active="home" />

      <div className="mx-auto max-w-7xl space-y-10 px-4 py-10 sm:px-6 lg:px-8">
        {/* Profile Overview Grid */}
        <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <h2 className="font-serif text-2xl font-semibold text-navy-950">About {journal.acronym}</h2>
            <p className="max-w-[70ch] font-body text-base leading-relaxed text-ink">
              {journal.shortDescription || journal.fullDescription || `Welcome to ${journal.name} (${journal.acronym}). Journal overview details will be published here by the editorial office.`}
            </p>
            {journal.aims && (
              <div className="rounded-r border border-border-hairline border-l-2 border-l-gold-500 bg-surface p-5">
                <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-navy-900">
                  Journal Aims
                </h3>
                <p className="mt-1.5 font-body text-sm leading-relaxed text-ink-muted">{journal.aims}</p>
              </div>
            )}
            <div className="flex flex-wrap gap-4 pt-1 font-sans text-sm font-medium">
              <Link href={`/journals/${slug}/aim-and-scope`} className="inline-flex items-center gap-1 text-accent-blue hover:underline">
                Aims &amp; Scope <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href={`/journals/${slug}/editorial-board`} className="inline-flex items-center gap-1 text-navy-900 hover:underline">
                Editorial Board <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href={`/journals/${slug}/author-guidelines`} className="inline-flex items-center gap-1 text-navy-900 hover:underline">
                Author Guidelines <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <aside className="space-y-4 lg:col-span-4">
            {journal.coverImageUrl && (
              <div className="flex justify-center rounded border border-border-hairline bg-white p-4">
                <img
                  src={journal.coverImageUrl}
                  alt={`${journal.name} cover`}
                  width={1200}
                  height={1600}
                  loading="lazy"
                  className="aspect-[3/4] w-full max-w-[240px] rounded border border-border-hairline object-cover"
                />
              </div>
            )}
            <div className="rounded border border-border-hairline bg-surface p-5">
            <h2 className="border-b border-border-hairline pb-2 font-sans text-xs font-semibold uppercase tracking-[0.06em] text-navy-900">
              Journal Specifications
            </h2>
            <dl className="mt-3 space-y-2.5 font-sans text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">Acronym</dt>
                <dd className="font-semibold text-navy-950">{journal.acronym}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">ISO 4 Abbreviation</dt>
                <dd className="text-right font-medium text-ink">{journal.standardAbbreviation}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">e-ISSN</dt>
                <dd className="text-right text-ink">{journal.issnOnline || 'Not yet assigned'}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-ink-muted">ISSN (Print)</dt>
                <dd className="text-right text-ink">{journal.issnPrint || 'Not yet assigned'}</dd>
              </div>
              {journal.doiPrefix && (
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">DOI Prefix</dt>
                  <dd className="text-right font-mono text-ink">{journal.doiPrefix}</dd>
                </div>
              )}
              {journal.publishingModel && (
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Publishing Model</dt>
                  <dd className="text-right text-ink">{journal.publishingModel}</dd>
                </div>
              )}
              {journal.publicationFrequency && (
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Frequency</dt>
                  <dd className="text-right text-ink">{journal.publicationFrequency}</dd>
                </div>
              )}
              {journal.peerReviewModel && (
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Peer Review</dt>
                  <dd className="text-right text-ink">{journal.peerReviewModel}</dd>
                </div>
              )}
              {journal.editorInChiefName && (
                <div className="flex justify-between gap-3">
                  <dt className="text-ink-muted">Editor-in-Chief</dt>
                  <dd className="text-right font-medium text-ink">{journal.editorInChiefName}</dd>
                </div>
              )}
            </dl>
            </div>
          </aside>
        </section>

        {/* Current Issue */}
        <section className="space-y-4 border-t border-border-hairline pt-8">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-serif text-2xl font-semibold text-navy-950">Current Issue</h2>
            <Link href={`/journals/${slug}/archives`} className="font-sans text-sm font-medium text-accent-blue hover:underline">
              View Archives
            </Link>
          </div>
          {currentIssue ? (
            <div className="grid grid-cols-1 items-center gap-8 rounded border border-border-hairline bg-white p-6 lg:grid-cols-12">
              <div className="flex justify-center lg:col-span-3">
                <IssueCover
                  coverImageUrl={currentIssue.coverImageUrl}
                  title={currentIssue.title}
                  volumeNumber={currentIssue.volumeNumber}
                  issueNumber={currentIssue.issueNumber}
                  publicationYear={currentIssue.publicationYear}
                  journalName={journal.name}
                  journalAbbreviation={journal.acronym}
                  issnOnline={journal.issnOnline}
                  isSpecialIssue={currentIssue.isSpecialIssue}
                />
              </div>
              <div className="space-y-3 lg:col-span-9">
                <h3 className="font-serif text-2xl font-semibold text-navy-950">
                  Volume {currentIssue.volumeNumber}, Issue {currentIssue.issueNumber} ({currentIssue.publicationYear}): {currentIssue.title}
                </h3>
                {currentIssue.publicationDate && (
                  <p className="font-sans text-xs text-ink-muted">
                    Published: {formatDate(currentIssue.publicationDate)}
                  </p>
                )}
                {currentIssue.description && (
                  <p className="font-body text-base text-ink-muted">{currentIssue.description}</p>
                )}
                <Link
                  href={`/issue/${currentIssue.slug}`}
                  className="inline-flex items-center gap-2 rounded bg-navy-900 px-4 py-2 font-sans text-sm font-medium text-white hover:bg-navy-800"
                >
                  <BookOpen className="h-4 w-4" aria-hidden="true" />
                  <span>View Issue</span>
                </Link>
              </div>
            </div>
          ) : (
            <div className="rounded border border-border-hairline bg-surface p-8 text-center">
              <p className="font-body text-base text-ink-muted">
                No issue has been published yet. Please check back for future publications.
              </p>
            </div>
          )}
        </section>

        {/* Latest Articles */}
        <section className="space-y-4 border-t border-border-hairline pt-8">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-serif text-2xl font-semibold text-navy-950">Latest Articles</h2>
            <Link href={`/journals/${slug}/articles`} className="font-sans text-sm font-medium text-accent-blue hover:underline">
              All Articles
            </Link>
          </div>
          {articles.length > 0 ? (
            <div className="divide-y divide-border-hairline">
              {articles.map((a) => (
                <ArticleListItem key={a.id} article={a} />
              ))}
            </div>
          ) : (
            <div className="rounded border border-border-hairline bg-surface p-8 text-center">
              <p className="font-body text-base text-ink-muted">No articles are currently available.</p>
            </div>
          )}
        </section>

        {/* Active Calls */}
        {calls.length > 0 && (
          <section className="space-y-4 border-t border-border-hairline pt-8">
            <h2 className="font-serif text-2xl font-semibold text-navy-950">Active Calls for Papers</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {calls.map((c) => (
                <article key={c.id} className="rounded border border-border-hairline bg-white p-5">
                  <h3 className="font-serif text-lg font-semibold text-navy-950">{c.title}</h3>
                  {c.submissionDeadline && (
                    <p className="mt-1 font-sans text-xs text-ink-muted">
                      Deadline: {formatDate(c.submissionDeadline)}
                    </p>
                  )}
                  {safeHref(c.submissionUrl) && (
                    <a
                      href={safeHref(c.submissionUrl) ?? undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 font-sans text-xs font-medium text-accent-blue hover:underline"
                    >
                      Submit Manuscript <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
