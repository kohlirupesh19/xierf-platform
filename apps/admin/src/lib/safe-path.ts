const INTERNAL_BASE = 'http://internal.invalid';

/**
 * Returns `raw` as an in-app path, or `null` when it could leave the dashboard.
 * Task and notification links are written by other users, so they must never open another site or run script.
 */
export function toSafeInternalPath(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  // Browsers read "\" as "/" and drop tabs and newlines, which would turn "/\evil.com" into another site.
  if (!value || !value.startsWith('/') || /[\\\u0000-\u001f\u007f]/.test(value)) return null;
  if (!URL.canParse(value, INTERNAL_BASE)) return null;
  const url = new URL(value, INTERNAL_BASE);
  if (url.origin !== INTERNAL_BASE) return null;
  const path = `${url.pathname}${url.search}${url.hash}`;
  return path.startsWith('//') ? null : path;
}
