import Link from 'next/link';
import { ArrowRight, Download } from 'lucide-react';
import { ARTICLE_TYPE_LABELS, type PublicArticleSummary } from '@ijfma/shared-types';
import { formatDate } from '@/lib/api';
import { doiHref, downloadHref } from '@/lib/urls';

export function ArticleListItem({
  article,
  showKeywords = true,
  compact = false,
}: {
  article: PublicArticleSummary;
  showKeywords?: boolean;
  compact?: boolean;
}) {
  const pdfDownloadUrl = downloadHref(article.pdfUrl);
  const maxAbstract = compact ? 220 : 280;
  const excerpt =
    article.abstract.length > maxAbstract
      ? `${article.abstract.slice(0, maxAbstract).trim()}…`
      : article.abstract;

  return (
    <article className="space-y-3 py-6 first:pt-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 font-sans text-[12px] text-[#525252]">
        <span className="rounded-full bg-[#050505] px-3 py-0.5 text-[11px] font-medium uppercase tracking-[0.04em] text-[#D8FD34]">
          {ARTICLE_TYPE_LABELS[article.articleType] || article.articleType}
        </span>

        {article.status === 'RETRACTED' && (
          <span className="rounded-full bg-[#FF3B30] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.04em] text-white">
            Retracted
          </span>
        )}

        {article.publicationDate && (
          <span>Published: {formatDate(article.publicationDate)}</span>
        )}

        {article.journal && (
          <Link href={`/journals/${article.journal.slug}`} className="font-medium text-[#050505] hover:underline">
            &bull; {article.journal.acronym}
          </Link>
        )}

        {article.volumeNumber != null && article.issueNumber != null && (
          <span>
            &bull; Vol. {article.volumeNumber}, Issue {article.issueNumber}
          </span>
        )}

        {article.pageRange && <span>&bull; pp. {article.pageRange}</span>}
      </div>

      <h3 className="font-display text-[22px] font-medium leading-[28px] tracking-[-0.015em] text-[#050505] transition-colors hover:text-[#303030]">
        <Link href={`/article/${article.slug}`}>{article.title}</Link>
      </h3>

      {article.authors.length > 0 && (
        <p className="font-sans text-[14px] font-medium text-[#303030]">
          {article.authors.map((a) => a.fullName).join(', ')}
        </p>
      )}

      <p className="max-w-4xl font-body text-[14px] leading-[22px] text-[#404040]">
        {excerpt}
      </p>

      {showKeywords && article.keywords.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 font-sans text-[12px]">
          <span className="font-medium uppercase tracking-[0.04em] text-[#525252]">
            Keywords:
          </span>
          {article.keywords.slice(0, 6).map((kw, idx) => (
            <span key={kw} className="inline-flex items-center gap-2">
              {idx > 0 && <span className="text-[#D4D4D4]" aria-hidden="true">&middot;</span>}
              <Link
                href={`/search?q=${encodeURIComponent(kw)}&field=keyword`}
                className="font-medium text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4 hover:bg-[#D8FD34]"
              >
                {kw}
              </Link>
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <div className="font-sans text-[12px] text-[#525252]">
          {article.doi && (
            <a
              href={doiHref(article.doi)}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4"
            >
              DOI: {article.doi}
            </a>
          )}
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={`/article/${article.slug}`}
            className="inline-flex items-center gap-1.5 font-sans text-[14px] font-bold text-[#050505] hover:underline"
          >
            <span>Read Article</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>

          {pdfDownloadUrl && (
            <a
              href={pdfDownloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-[36px] items-center gap-1.5 rounded-full bg-[#D8FD34] px-4 font-sans text-[12px] font-bold text-[#050505] transition-transform hover:-translate-y-0.5"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>PDF</span>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
