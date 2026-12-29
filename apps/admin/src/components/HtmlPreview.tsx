'use client';

import { useMemo } from 'react';
import { sanitizePreviewHtml } from '@/lib/sanitize-preview';

interface HtmlPreviewProps {
  html: string;
  className?: string;
}

/** The only place the dashboard renders stored or draft HTML. */
export function HtmlPreview({ html, className }: HtmlPreviewProps) {
  const clean = useMemo(() => sanitizePreviewHtml(html), [html]);
  if (!clean) {
    return (
      <div className={className}>
        <p><em>(Empty page content)</em></p>
      </div>
    );
  }
  return <div className={className} dangerouslySetInnerHTML={{ __html: clean }} />;
}
