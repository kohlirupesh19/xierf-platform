import Link from 'next/link';
import { Download, ExternalLink, FileEdit } from 'lucide-react';
import {
  ARTICLE_TYPE_LABELS,
  type JournalSettingsPublic,
  type PublicIssueDetail,
} from '@ijfma/shared-types';
import { formatDate } from '@/lib/api';
import { IssueCover } from './IssueCover';

export function IssueDetailView({
  issue,
  settings,
  isPreview = false,
  previewStatus,
  badgeLabel = 'Current Issue',
}: {
  issue: PublicIssueDetail;
  settings: JournalSettingsPublic;
  isPreview?: boolean;
  previewStatus?: string;
  badgeLabel?: string;
}) {
  const pubDateFormatted = issue.publicationDate ? formatDate(issue.publicationDate) : null;
  const rawSubmit = settings.googleFormUrl;
  const isEmailSubmit = Boolean(rawSubmit && rawSubmit.includes('@') && !rawSubmit.includes('://'));
  const submitHref = rawSubmit
    ? isEmailSubmit
      ? `mailto:${rawSubmit}?subject=${encodeURIComponent('Manuscript Submission')}`
      : rawSubmit
    : '/submission';
  const submitExternal = Boolean(rawSubmit && !isEmailSubmit && !rawSubmit.startsWith('mailto:'));

  return (
    <div className="space-y-10">
      {isPreview && (
        <div
          role="status"
          className="rounded border border-gold-500 bg-gold-100 px-4 py-2.5 text-center font-sans text-xs font-medium text-navy-900"
        >
          ADMINISTRATOR DRAFT PREVIEW ({previewStatus || 'DRAFT'}) — Rendered using the live IJFMA Issue presentation. Not publicly visible.
        </div>
      )}

      {/* Issue Showcase Header */}
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <div className="flex justify-center lg:col-span-4 lg:justify-start">
          <IssueCover
            coverImageUrl={issue.coverImageUrl}
            title={issue.title}
            volumeNumber={issue.volumeNumber}
            issueNumber={issue.issueNumber}
            publicationYear={issue.publicationYear}
            publicationDateFormatted={pubDateFormatted}
            journalName={settings.journalName}
            journalAbbreviation={settings.journalAbbreviation}
            issnOnline={settings.issnOnline}
            isSpecialIssue={issue.isSpecialIssue}
          />
        </div>

        <div className="space-y-5 lg:col-span-8">
          <div className="flex flex-wrap items-center gap-3 font-sans text-xs text-ink-muted">
            <span className="rounded border border-border-hairline bg-surface px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-navy-900">
              {issue.isSpecialIssue ? 'Special Issue' : badgeLabel}
            </span>
            <span>
              Volume {issue.volumeNumber}, Issue {issue.issueNumber} &bull; {issue.publicationYear}
            </span>
            {pubDateFormatted && (
              <>
                <span aria-hidden="true">&bull;</span>
                <span>Published: {pubDateFormatted}</span>
              </>
            )}
            <span aria-hidden="true">&bull;</span>
            <span>
              {issue.articles.length}{' '}
              {issue.articles.length === 1 ? 'Peer-Reviewed Article' : 'Peer-Reviewed Articles'}
            </span>
          </div>

          <h2 className="font-serif text-3xl font-semibold leading-tight text-navy-950">
            {issue.title}
          </h2>

          {issue.issueDoi && (
            <p className="font-sans text-sm text-ink-muted">
              <strong className="text-ink">Issue DOI:</strong>{' '}
              <a
                href={`https://doi.org/${issue.issueDoi}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-accent-blue hover:underline"
              >
                {issue.issueDoi}
              </a>
            </p>
          )}

          {issue.description && (
            <p className="font-body text-base leading-relaxed text-ink-muted">
              {issue.description}
            </p>
          )}

          {issue.editorialNote && (
            <div className="rounded-r border-l-2 border-gold-500 bg-surface p-5">
              <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.05em] text-navy-800">
                Editorial Note
              </p>
              <p className="mt-2 whitespace-pre-line font-body text-base leading-relaxed text-ink">
                {issue.editorialNote}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            {submitExternal ? (
              <a
                href={submitHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-sm font-medium text-navy-900 transition-colors hover:bg-surface"
              >
                <FileEdit className="h-4 w-4" aria-hidden="true" />
                <span>Submit to Next Issue</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ) : (
              <Link
                href="/submission"
                className="inline-flex items-center gap-2 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-sm font-medium text-navy-900 transition-colors hover:bg-surface"
              >
                <FileEdit className="h-4 w-4" aria-hidden="true" />
                <span>Submit to Next Issue</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Table of Contents */}
      <section
        aria-labelledby="toc-heading"
        className="rounded border border-border-hairline bg-white"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline bg-surface px-6 py-4">
          <h3 id="toc-heading" className="font-sans text-base font-semibold text-navy-900">
            Table of Contents
          </h3>
          <span className="font-sans text-xs text-ink-muted">
            {issue.articles.length} {issue.articles.length === 1 ? 'Article' : 'Articles'}
          </span>
        </div>

        {issue.articles.length === 0 ? (
          <div className="p-8 text-center font-body text-sm text-ink-muted">
            No articles are currently available in this issue.
          </div>
        ) : (
          <div className="divide-y divide-border-hairline">
            {issue.articles.map((article) => (
              <article
                key={article.id}
                className="p-6 transition-colors hover:bg-surface-muted"
              >
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
                  <div className="max-w-3xl space-y-2">
                    <div className="flex flex-wrap items-center gap-2 font-sans text-xs text-ink-muted">
                      <span className="rounded border border-border-hairline bg-surface px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-navy-800">
                        {ARTICLE_TYPE_LABELS[article.articleType] || article.articleType}
                      </span>
                      {article.status === 'RETRACTED' && (
                        <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-red-800">
                          Retracted
                        </span>
                      )}
                      {article.pageRange && <span>pp. {article.pageRange}</span>}
                      {article.doi && (
                        <>
                          {article.pageRange && <span aria-hidden="true">&bull;</span>}
                          <a
                            href={`https://doi.org/${article.doi}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-accent-blue hover:underline"
                          >
                            DOI: {article.doi}
                          </a>
                        </>
                      )}
                    </div>

                    <h4 className="font-serif text-xl font-semibold leading-snug text-navy-950">
                      <Link
                        href={isPreview ? `#` : `/article/${article.slug}`}
                        className="hover:text-navy-800 hover:underline"
                      >
                        {article.title}
                      </Link>
                    </h4>

                    {article.authors.length > 0 && (
                      <p className="font-body text-sm text-ink-muted">
                        {article.authors.map((a) => a.fullName).join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {!isPreview && (
                      <Link
                        href={`/article/${article.slug}`}
                        className="font-sans text-sm font-medium text-accent-blue hover:underline"
                      >
                        Read Article
                      </Link>
                    )}
                    {article.pdfUrl && (
                      <a
                        href={`${article.pdfUrl}?download=1`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded border border-border-hairline bg-white px-3 py-1.5 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-surface"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>PDF</span>
                      </a>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
