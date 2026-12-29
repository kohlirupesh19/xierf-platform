/**
 * Every link that comes from the CMS or an article record goes through this module, so a stored
 * `javascript:` or `data:` address can never become clickable.
 */
const HTTP_PROTOCOLS = new Set(['https:', 'http:']);
const EMAIL_REGEX = /^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/;
// Browsers drop these characters while parsing, so "java\tscript:" would otherwise slip through.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export function safeHttpUrl(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || CONTROL_CHARACTERS.test(value) || !URL.canParse(value)) return null;
  return HTTP_PROTOCOLS.has(new URL(value).protocol) ? value : null;
}

export function mailtoHref(email: string | null | undefined, subject?: string): string | null {
  const value = email?.trim();
  if (!value || !EMAIL_REGEX.test(value)) return null;
  return `mailto:${value}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`;
}

function isInternalPath(value: string): boolean {
  if (value.startsWith('#')) return true;
  // "//host" and "/\host" are read by browsers as another website.
  return /^\/(?![/\\])/.test(value) && !value.includes('\\');
}

/** Returns a link target limited to web addresses, email links and paths on this site. */
export function safeHref(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || CONTROL_CHARACTERS.test(value)) return null;
  if (isInternalPath(value)) return value;
  if (/^mailto:/i.test(value)) {
    return EMAIL_REGEX.test(value.slice('mailto:'.length).split('?')[0]) ? value : null;
  }
  return safeHttpUrl(value);
}

export function isExternalHref(href: string): boolean {
  return /^https?:/i.test(href);
}

/** Asks the API to send a media file as a download instead of displaying it. */
export function downloadHref(raw: string | null | undefined): string | null {
  const url = safeHttpUrl(raw);
  if (!url) return null;
  const parsed = new URL(url);
  parsed.searchParams.set('download', '1');
  return parsed.toString();
}

export function doiHref(doi: string): string {
  return `https://doi.org/${encodeURI(doi.trim())}`;
}

/** ORCID records may be stored as a bare identifier or as a full profile address. */
export function orcidHref(orcid: string | null | undefined): string | null {
  const id = orcid?.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0];
  return id ? `https://orcid.org/${id.toUpperCase()}` : null;
}

export interface SubmissionTarget {
  href: string;
  isEmail: boolean;
  email: string | null;
}

/** Turns a configured submission address (an email, `mailto:` link or web address) into a safe link. */
export function resolveSubmissionTarget(
  raw: string | null | undefined,
  journalLabel?: string,
): SubmissionTarget | null {
  const value = raw?.trim();
  if (!value) return null;
  const subject = journalLabel ? `Manuscript Submission — ${journalLabel}` : 'Manuscript Submission';

  const address = value.replace(/^mailto:/i, '');
  const email = address.split('?')[0].trim();
  const emailHref = mailtoHref(email, subject);
  if (emailHref) {
    const hasOwnQuery = address !== value && address.includes('?');
    return { href: hasOwnQuery ? `mailto:${address}` : emailHref, isEmail: true, email };
  }

  const href = safeHttpUrl(value);
  return href ? { href, isEmail: false, email: null } : null;
}
