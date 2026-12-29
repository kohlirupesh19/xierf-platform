import DOMPurify from 'dompurify';

/** Same tags the public website keeps, so a preview shows what visitors will see. */
const PREVIEW_OPTIONS = {
  ALLOWED_TAGS: [
    'h1', 'h2', 'h3', 'h4', 'p', 'br', 'hr',
    'ul', 'ol', 'li', 'blockquote',
    'strong', 'b', 'em', 'i', 'u', 'sub', 'sup', 'code', 'pre',
    'a', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  ],
  ALLOWED_ATTR: ['href', 'title', 'colspan', 'rowspan'],
  ALLOW_ARIA_ATTR: false,
  ALLOW_DATA_ATTR: false,
};

/** Cleans unsaved editor HTML. Returns an empty string where there is no DOM to sanitize with. */
export function sanitizePreviewHtml(dirty: string): string {
  return DOMPurify.isSupported ? DOMPurify.sanitize(dirty, PREVIEW_OPTIONS) : '';
}
