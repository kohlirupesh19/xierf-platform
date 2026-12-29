'use client';

import { useState } from 'react';
import { Check, Copy, Download, Quote, Share2 } from 'lucide-react';
import { doiHref } from '@/lib/urls';

export function ArticleActionBar({
  title,
  pdfDownloadUrl,
  doi,
  shareable,
}: {
  title: string;
  pdfDownloadUrl: string | null;
  doi: string | null;
  /** False in draft previews, whose address contains a private access token. */
  shareable: boolean;
}) {
  const [doiCopied, setDoiCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  async function handleCopyDoi() {
    if (!doi) return;
    try {
      await navigator.clipboard.writeText(doiHref(doi));
      setDoiCopied(true);
      setTimeout(() => setDoiCopied(false), 2000);
    } catch {
      setDoiCopied(false);
    }
  }

  async function handleShare() {
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setShareCopied(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5 border-b border-border-hairline py-4">
      {pdfDownloadUrl && (
        <a
          href={pdfDownloadUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded bg-navy-900 px-4 py-2 font-sans text-sm font-medium text-white transition-colors hover:bg-navy-800"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download PDF</span>
        </a>
      )}

      <a
        href="#citation-exporter"
        className="inline-flex items-center gap-2 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-sm font-medium text-navy-900 transition-colors hover:bg-surface"
      >
        <Quote className="h-4 w-4" aria-hidden="true" />
        <span>Cite Article</span>
      </a>

      {doi && (
        <button
          type="button"
          onClick={() => void handleCopyDoi()}
          className="inline-flex items-center gap-2 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-sm font-medium text-navy-900 transition-colors hover:bg-surface"
        >
          {doiCopied ? (
            <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{doiCopied ? 'DOI Copied' : 'Copy DOI'}</span>
        </button>
      )}

      {shareable && (
        <button
          type="button"
          onClick={() => void handleShare()}
          className="inline-flex items-center gap-2 rounded border border-border-hairline bg-white px-4 py-2 font-sans text-sm font-medium text-navy-900 transition-colors hover:bg-surface"
        >
          {shareCopied ? (
            <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          ) : (
            <Share2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{shareCopied ? 'Link Copied' : 'Share Article'}</span>
        </button>
      )}
    </div>
  );
}
