import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  ExternalLink,
  FileText,
  LockOpen,
  Paperclip,
} from 'lucide-react';
import {
  ARTICLE_TYPE_LABELS,
  type JournalSettingsPublic,
  type PublicArticleDetail,
} from '@ijfma/shared-types';
import { formatDate, SITE_URL } from '@/lib/api';
import { publicationBreadcrumbs, publicationIdentity } from '@/lib/publication-identity';
import { doiHref, downloadHref, orcidHref, safeHttpUrl } from '@/lib/urls';
import { Breadcrumbs } from './Breadcrumbs';
import { JsonLd } from './JsonLd';
import { ArticleActionBar } from './ArticleActionBar';
import { CitationExporter } from './CitationExporter';
import { ArticleListItem } from './ArticleListItem';
import { ArticleThumbnail } from './ArticleThumbnail';

export function ArticleDetailView({
  article,
  settings,
  isPreview = false,
  previewStatus,
}: {
  article: PublicArticleDetail;
  settings: JournalSettingsPublic;
  isPreview?: boolean;
  previewStatus?: string;
}) {
  const identity = publicationIdentity(article.journal, settings);
  const pdfUrl = safeHttpUrl(article.pdfUrl);
  const pdfDownloadUrl = downloadHref(article.pdfUrl);
  const issns = [identity.issnOnline, identity.issnPrint].filter(Boolean);

  const jsonLd = !isPreview
    ? {
        '@context': 'https://schema.org',
        '@type': 'ScholarlyArticle',
        headline: article.title,
        abstract: article.abstract,
        datePublished: article.publicationDate ?? undefined,
        author: article.authors.map((a) => ({
          '@type': 'Person',
          name: a.fullName,
          affiliation: a.affiliation ? { '@type': 'Organization', name: a.affiliation } : undefined,
        })),
        isPartOf: {
          '@type': 'Periodical',
          name: identity.name,
          issn: issns.length > 0 ? issns : undefined,
        },
        keywords: article.keywords.join(', '),
        identifier: article.doi ? `https://doi.org/${article.doi}` : undefined,
        url: `${SITE_URL}/article/${article.slug}`,
      }
    : null;

  const breadcrumbItems = [
    ...publicationBreadcrumbs(identity),
    ...(article.issue
      ? [
          { label: 'Issues', href: `${identity.homeHref ?? ''}/archives` },
          {
            label: `Vol. ${article.issue.volumeNumber}, Issue ${article.issue.issueNumber} (${article.issue.publicationYear})`,
            href: `/issue/${article.issue.slug}`,
          },
        ]
      : [{ label: 'Articles', href: `${identity.homeHref ?? ''}/articles` }]),
    {
      label: article.title.length > 56 ? `${article.title.slice(0, 56)}…` : article.title,
      href: `/article/${article.slug}`,
    },
  ];

  const statements = [
    { label: 'Funding Information', value: article.fundingStatement },
    { label: 'Conflict of Interest', value: article.conflictOfInterest },
    { label: 'Data Availability', value: article.dataAvailability },
    { label: 'Author Contributions', value: article.authorContributions },
    { label: 'Ethics Statement', value: article.ethicsStatement },
    { label: 'AI Disclosure', value: article.aiDisclosure },
    { label: 'Acknowledgements', value: article.acknowledgements },
    {
      label: 'Copyright & License',
      value: [article.copyrightStatement, article.license ? `License: ${article.license}.` : null]
        .filter(Boolean)
        .join(' '),
    },
  ].filter((s) => Boolean(s.value && s.value.trim()));

  return (
    <div>
      {jsonLd && (
        <JsonLd data={jsonLd} />
      )}

      {isPreview && (
        <div
          role="status"
          className="border-b border-gold-500 bg-gold-100 px-4 py-2.5 text-center font-sans text-xs font-medium text-navy-900"
        >
          ADMINISTRATOR DRAFT PREVIEW ({previewStatus || article.status}) — Rendered with the live article layout. Not publicly indexed or accessible without an authorized preview token.
        </div>
      )}

      {/* Breadcrumb Strip */}
      <div className="border-b border-border-hairline bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 lg:px-8">
          <Breadcrumbs items={breadcrumbItems} includeJsonLd={!isPreview} />
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        {article.isCorrected && article.correctionNotice && (
          <div role="note" className="mb-8 rounded border border-gold-500 bg-gold-100 p-4 text-navy-900">
            <p className="font-sans text-xs font-semibold uppercase tracking-[0.05em]">Correction</p>
            <p className="mt-1 whitespace-pre-line font-body text-sm">{article.correctionNotice}</p>
          </div>
        )}

        {article.status === 'RETRACTED' && (
          <div
            role="alert"
            className="mb-8 flex items-start gap-3 rounded border border-red-300 bg-red-50 p-4 text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-sans text-xs font-semibold uppercase tracking-[0.05em]">
                Retracted Article
              </p>
              <p className="mt-1 font-body text-sm">
                {article.retractionNotice ||
                  'This article has been formally retracted. It remains visible solely to preserve the transparency of the scholarly record.'}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Main 8-column Reading Pane */}
          <article className="rounded border border-border-hairline bg-white p-6 md:p-10 lg:col-span-8">
            <header className="border-b border-border-hairline pb-7">
              <div className="mb-4 flex flex-wrap items-center gap-2 font-sans text-[11px] font-semibold uppercase tracking-[0.05em]">
                <span className="rounded border border-border-hairline bg-surface px-2.5 py-1 text-navy-800">
                  {ARTICLE_TYPE_LABELS[article.articleType] || article.articleType}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-gold-500/80 bg-white px-2.5 py-1 text-gold-600">
                  <LockOpen className="h-3 w-3" aria-hidden="true" />
                  Open Access
                </span>
                {article.subjectCategory && (
                  <span className="px-1.5 py-1 text-ink-muted">{article.subjectCategory}</span>
                )}
              </div>

              <h1 className="font-serif text-3xl font-semibold leading-tight tracking-[-0.015em] text-navy-950 sm:text-[2.25rem] sm:leading-[1.2]">
                {article.title}
              </h1>

              {/* Authors */}
              {article.authors.length > 0 && (
                <div className="mt-5 space-y-3">
                  <p className="font-body text-base leading-relaxed text-ink">
                    {article.authors.map((a, idx) => (
                      <span key={a.id}>
                        {idx > 0 && (idx === article.authors.length - 1 ? ', and ' : ', ')}
                        <span className="font-semibold text-navy-900">{a.fullName}</span>
                        <sup className="ml-0.5 font-sans text-xs font-semibold text-accent-blue">
                          {idx + 1}
                          {a.isCorresponding ? '*' : ''}
                        </sup>
                        {orcidHref(a.orcid) && (
                          <a
                            href={orcidHref(a.orcid) ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-1 font-sans text-[10px] font-semibold text-accent-blue hover:underline"
                            aria-label={`ORCID profile for ${a.fullName}`}
                          >
                            ORCID
                          </a>
                        )}
                      </span>
                    ))}
                  </p>

                  <ol className="space-y-1 font-body text-sm text-ink-muted">
                    {article.authors.map((a, idx) => (
                      <li key={`${a.id}-aff`}>
                        <sup className="mr-1 font-sans text-xs font-semibold text-accent-blue">
                          {idx + 1}
                        </sup>
                        {[a.affiliation, a.country].filter(Boolean).join(', ') ||
                          'Affiliation not specified'}
                        {a.isCorresponding && ' · *Corresponding author'}
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Publication Metadata Row */}
              {(article.publicationDate ||
                article.issue ||
                article.pageRange ||
                article.articleNumber ||
                article.doi) && (
                <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border-hairline pt-4 font-sans text-xs text-ink-muted">
                  {article.publicationDate && (
                    <span>
                      <strong className="text-ink">Published:</strong>{' '}
                      {formatDate(article.publicationDate)}
                    </span>
                  )}
                  {(article.issue || article.volumeNumber != null) && (
                    <span>
                      <strong className="text-ink">Volume/Issue:</strong>{' '}
                      {article.volumeNumber != null ? `Vol. ${article.volumeNumber}` : ''}
                      {article.issueNumber != null ? `, Issue ${article.issueNumber}` : ''}
                      {article.pageRange ? `, pp. ${article.pageRange}` : ''}
                      {!article.pageRange && article.articleNumber
                        ? `, Article ${article.articleNumber}`
                        : ''}
                    </span>
                  )}
                  {article.doi && (
                    <span>
                      <strong className="text-ink">DOI:</strong>{' '}
                      <a
                        href={doiHref(article.doi)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent-blue hover:underline"
                      >
                        {article.doi}
                      </a>
                    </span>
                  )}
                </div>
              )}
            </header>

            <ArticleActionBar
              title={article.title}
              pdfDownloadUrl={pdfDownloadUrl}
              doi={article.doi}
              shareable={!isPreview}
            />

            <div className="space-y-8 pt-7">
              {/* Abstract Callout */}
              <section
                aria-labelledby="abstract-heading"
                className="rounded-r border-l-2 border-gold-500 bg-surface p-6"
              >
                <h2
                  id="abstract-heading"
                  className="font-sans text-sm font-semibold uppercase tracking-[0.04em] text-navy-900"
                >
                  Abstract
                </h2>
                <p className="mt-2.5 max-w-[72ch] whitespace-pre-line font-body text-base leading-[1.7] text-ink">
                  {article.abstract}
                </p>
              </section>

              {/* Keywords */}
              {article.keywords.length > 0 && (
                <section aria-labelledby="keywords-heading" className="border-b border-border-hairline pb-6">
                  <h2
                    id="keywords-heading"
                    className="font-sans text-xs font-semibold uppercase tracking-[0.05em] text-ink-muted"
                  >
                    Keywords
                  </h2>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {article.keywords.map((kw) => (
                      <Link
                        key={kw}
                        href={`/search?q=${encodeURIComponent(kw)}&field=keyword`}
                        className="rounded border border-border-hairline bg-surface px-3 py-1 font-sans text-xs font-medium text-navy-800 transition-colors hover:border-accent-blue hover:text-navy-900"
                      >
                        {kw}
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {/* Full-Text PDF Preview */}
              {pdfUrl && (
                <section aria-labelledby="pdf-viewer-heading" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="pdf-viewer-heading"
                      className="font-serif text-xl font-semibold text-navy-900"
                    >
                      Full-Text Manuscript (PDF)
                    </h2>
                    <a
                      href={pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-sans text-xs font-medium text-accent-blue hover:underline"
                    >
                      <span>Open in new tab</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                  <div className="overflow-hidden rounded border border-border-hairline bg-surface">
                    <iframe
                      src={pdfUrl}
                      title={`Full-text PDF for ${article.title}`}
                      className="h-[600px] w-full"
                    />
                  </div>
                </section>
              )}

              {/* References */}
              {article.references.length > 0 && (
                <section
                  aria-labelledby="references-heading"
                  className="border-t border-border-hairline pt-7"
                >
                  <h2
                    id="references-heading"
                    className="font-serif text-2xl font-semibold text-navy-900"
                  >
                    References
                  </h2>
                  <ol className="mt-4 space-y-2.5 font-body text-sm leading-relaxed text-ink">
                    {article.references.map((ref) => (
                      <li key={ref.id} className="reference-hanging">
                        <span className="mr-2 font-sans text-xs font-semibold text-ink-muted">
                          [{ref.order}]
                        </span>
                        <span>{ref.citationText}</span>
                        {ref.doi && (
                          <>
                            {' '}
                            <a
                              href={doiHref(ref.doi)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-accent-blue hover:underline"
                            >
                              https://doi.org/{ref.doi}
                            </a>
                          </>
                        )}
                        {!ref.doi && safeHttpUrl(ref.url) && (
                          <>
                            {' '}
                            <a
                              href={safeHttpUrl(ref.url) ?? undefined}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-accent-blue hover:underline"
                            >
                              Link
                            </a>
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {/* Author Declarations & Statements */}
              {statements.length > 0 && (
                <section
                  aria-labelledby="declarations-heading"
                  className="space-y-4 border-t border-border-hairline pt-7"
                >
                  <h2 id="declarations-heading" className="sr-only">
                    Article Declarations and Licensing
                  </h2>
                  {statements.map((s) => (
                    <div
                      key={s.label}
                      className="rounded border border-border-hairline bg-surface-muted p-4"
                    >
                      <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.05em] text-navy-900">
                        {s.label}
                      </h3>
                      <p className="mt-1.5 whitespace-pre-line font-body text-sm leading-relaxed text-ink">
                        {s.value}
                      </p>
                    </div>
                  ))}
                </section>
              )}
            </div>
          </article>

          {/* Right 4-Column Sticky Sidebar */}
          <aside className="space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            {/* Primary Download Box */}
            <div className="rounded border border-border-hairline bg-white p-5">
              {pdfDownloadUrl ? (
                <a
                  href={pdfDownloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex w-full items-center justify-center gap-2 rounded bg-navy-900 px-4 py-2.5 font-sans text-sm font-medium text-white transition-colors hover:bg-navy-800"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download Full Article (PDF)</span>
                </a>
              ) : (
                <div className="flex items-center gap-2 rounded border border-border-hairline bg-surface p-3 font-sans text-xs text-ink-muted">
                  <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>PDF file is not attached yet.</span>
                </div>
              )}

              {article.supplementaryFiles.length > 0 && (
                <div className="mt-4 border-t border-border-hairline pt-4">
                  <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.05em] text-navy-900">
                    Supplementary Files
                  </h3>
                  <ul className="mt-2 space-y-1.5 font-sans text-xs">
                    {article.supplementaryFiles.map((f) => (
                      <li key={f.id}>
                        <a
                          href={downloadHref(f.fileUrl) ?? undefined}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-accent-blue hover:underline"
                        >
                          <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{f.label}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Optional Article Thumbnail / Domain Illustration */}
            <figure className="overflow-hidden rounded border border-border-hairline bg-white">
              <ArticleThumbnail
                thumbnailUrl={article.thumbnailUrl}
                title={article.title}
                subjectCategory={article.subjectCategory}
                className="rounded-none border-0"
              />
              <figcaption className="border-t border-border-hairline px-4 py-2 font-sans text-[10px] font-semibold uppercase tracking-[0.05em] text-ink-muted">
                {article.thumbnailUrl
                  ? 'Article Graphical Abstract'
                  : `Domain Illustration · ${article.subjectCategory || 'Frontier AI Models'}`}
              </figcaption>
            </figure>

            {/* Article Information Card */}
            <div className="rounded border border-border-hairline bg-white p-5">
              <h2 className="border-b border-border-hairline pb-2.5 font-sans text-sm font-semibold text-navy-900">
                Article Information
              </h2>
              <dl className="mt-3 space-y-2.5 font-sans text-xs">
                <div className="flex justify-between gap-4">
                  <dt className="text-ink-muted">Journal</dt>
                  <dd className="text-right font-medium text-ink">
                    {identity.homeHref ? (
                      <Link href={identity.homeHref} className="text-accent-blue hover:underline">
                        {identity.name}
                      </Link>
                    ) : (
                      identity.name
                    )}
                  </dd>
                </div>
                {article.publicationDate && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">Published</dt>
                    <dd className="text-right font-medium text-ink">
                      {formatDate(article.publicationDate)}
                    </dd>
                  </div>
                )}
                {article.receivedDate && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">Received</dt>
                    <dd className="text-right text-ink">{formatDate(article.receivedDate)}</dd>
                  </div>
                )}
                {article.revisedDate && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">Revised</dt>
                    <dd className="text-right text-ink">{formatDate(article.revisedDate)}</dd>
                  </div>
                )}
                {article.acceptedDate && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">Accepted</dt>
                    <dd className="text-right text-ink">{formatDate(article.acceptedDate)}</dd>
                  </div>
                )}
                {(article.volumeNumber != null || article.issueNumber != null) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">Volume / Issue</dt>
                    <dd className="text-right font-medium text-ink">
                      Vol. {article.volumeNumber ?? '—'}, Issue {article.issueNumber ?? '—'}
                    </dd>
                  </div>
                )}
                {(article.pageRange || article.articleNumber) && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">
                      {article.pageRange ? 'Pages' : 'Article Number'}
                    </dt>
                    <dd className="text-right text-ink">
                      {article.pageRange || article.articleNumber}
                    </dd>
                  </div>
                )}
                {article.doi && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">DOI</dt>
                    <dd className="text-right">
                      <a
                        href={doiHref(article.doi)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="break-all text-accent-blue hover:underline"
                      >
                        {article.doi}
                      </a>
                    </dd>
                  </div>
                )}
                {article.license && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-ink-muted">License</dt>
                    <dd className="text-right text-ink">{article.license}</dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Citation Exporter */}
            <CitationExporter citations={article.citations} />

            {/* Related Articles */}
            {article.relatedArticles.length > 0 && (
              <div className="rounded border border-border-hairline bg-white p-5">
                <h2 className="border-b border-border-hairline pb-2.5 font-sans text-sm font-semibold text-navy-900">
                  Related Articles
                </h2>
                <ul className="mt-3 divide-y divide-border-hairline">
                  {article.relatedArticles.map((rel) => (
                    <li key={rel.id} className="py-3 first:pt-1 last:pb-0">
                      <Link
                        href={`/article/${rel.slug}`}
                        className="block font-serif text-sm font-semibold leading-snug text-navy-900 hover:text-accent-blue hover:underline"
                      >
                        {rel.title}
                      </Link>
                      {rel.authors.length > 0 && (
                        <p className="mt-1 font-sans text-xs text-ink-muted">
                          {rel.authors.slice(0, 3).map((a) => a.fullName).join(', ')}
                          {rel.authors.length > 3 ? ' et al.' : ''}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Issue Context Box */}
            {article.issue && (
              <div className="rounded border border-border-hairline bg-surface p-5">
                <h2 className="font-sans text-sm font-semibold text-navy-900">
                  Issue Information
                </h2>
                <p className="mt-1.5 font-body text-sm text-ink-muted">
                  Volume {article.issue.volumeNumber}, Issue {article.issue.issueNumber} (
                  {article.issue.publicationYear})
                </p>
                <p className="mt-0.5 font-serif text-sm font-semibold text-navy-900">
                  {article.issue.title}
                </p>
                <Link
                  href={`/issue/${article.issue.slug}`}
                  className="mt-3 inline-flex items-center gap-1.5 font-sans text-xs font-medium text-accent-blue hover:underline"
                >
                  <span>View Table of Contents</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </aside>
        </div>

        {/* Related Articles expanded below on mobile if needed */}
        {article.relatedArticles.length > 0 && (
          <section className="mt-12 border-t border-border-hairline pt-8 lg:hidden">
            <h2 className="font-serif text-2xl font-semibold text-navy-900">Related Articles</h2>
            <div className="mt-2 divide-y divide-border-hairline">
              {article.relatedArticles.map((rel) => (
                <ArticleListItem key={rel.id} article={rel} compact />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
