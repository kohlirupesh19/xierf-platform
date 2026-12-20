'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

type FormatKey = 'apa' | 'ieee' | 'bibtex' | 'vancouver';

const LABELS: Record<FormatKey, string> = {
  apa: 'APA',
  ieee: 'IEEE',
  bibtex: 'BibTeX',
  vancouver: 'Vancouver',
};

export function CitationExporter({
  citations,
}: {
  citations: Record<FormatKey, string>;
}) {
  const [format, setFormat] = useState<FormatKey>('apa');
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(citations[format]);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section
      id="citation-exporter"
      aria-labelledby="citation-exporter-heading"
      className="scroll-mt-28 rounded border border-border-hairline bg-white p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-hairline pb-3">
        <h2
          id="citation-exporter-heading"
          className="font-sans text-sm font-semibold text-navy-900"
        >
          Citation Exporter
        </h2>
        <div role="tablist" aria-label="Citation format" className="flex flex-wrap gap-1">
          {(Object.keys(LABELS) as FormatKey[]).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={format === key}
              onClick={() => {
                setFormat(key);
                setCopied(false);
              }}
              className={`rounded px-2.5 py-1 font-sans text-xs font-medium transition-colors ${
                format === key
                  ? 'bg-navy-900 text-white'
                  : 'border border-border-hairline bg-surface text-ink-muted hover:text-navy-900'
              }`}
            >
              {LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      {format === 'bibtex' ? (
        <pre className="mt-3 overflow-x-auto rounded border border-border-hairline bg-surface p-3.5 font-mono text-xs leading-relaxed text-ink">
          {citations[format]}
        </pre>
      ) : (
        <p className="mt-3 rounded border border-border-hairline bg-surface p-3.5 font-body text-sm leading-relaxed text-ink">
          {citations[format]}
        </p>
      )}

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="font-sans text-xs text-ink-muted" aria-live="polite">
          {copied ? 'Citation copied to clipboard.' : 'Generated from verified article metadata.'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded border border-border-hairline bg-white px-3 py-1.5 font-sans text-xs font-medium text-navy-900 transition-colors hover:bg-surface"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{copied ? 'Copied' : 'Copy Citation'}</span>
        </button>
      </div>
    </section>
  );
}
