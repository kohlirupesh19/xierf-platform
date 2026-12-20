import Link from 'next/link';
import { Mail } from 'lucide-react';
import type { PublicJournalDetail } from '@ijfma/shared-types';
import type { PublicJournalFooterConfig, PublicJournalPageItem } from '@/lib/api';

export function JournalSiteFooter({
  journal,
  pages,
  footerConfig,
}: {
  journal: PublicJournalDetail;
  pages: PublicJournalPageItem[];
  footerConfig?: PublicJournalFooterConfig | null;
}) {
  const base = `/journals/${journal.slug}`;

  // Only published pages belonging to this journal that are marked for footer or policies
  const seen = new Set<string>();
  const footerLinks = pages
    .filter((p) => p.showInFooter || p.navigationGroup === 'footer')
    .filter((p) => {
      if (seen.has(p.baseSlug)) return false;
      seen.add(p.baseSlug);
      return true;
    })
    .slice(0, 8);

  return (
    <footer className="mt-16 border-t border-[#E5E5E5] bg-[#F7F7F7] text-[#050505]">
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 sm:px-6 md:grid-cols-12 lg:px-8">
        <div className="space-y-2.5 md:col-span-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-[#050505] px-2 py-0.5 font-sans text-[11px] font-bold uppercase tracking-[0.05em] text-[#D8FD34]">
              {journal.acronym}
            </span>
            {journal.issnOnline && (
              <span className="font-sans text-xs text-[#525252]">e-ISSN: {journal.issnOnline}</span>
            )}
            {journal.issnPrint && (
              <span className="font-sans text-xs text-[#525252]">ISSN: {journal.issnPrint}</span>
            )}
          </div>
          <h2 className="font-display text-lg font-medium text-[#050505]">{journal.name}</h2>
          {journal.shortDescription && (
            <p className="max-w-md font-body text-xs leading-relaxed text-[#525252]">
              {journal.shortDescription}
            </p>
          )}
          {journal.editorialEmail && (
            <p className="inline-flex items-center gap-1.5 pt-1 font-sans text-xs text-[#050505]">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <a href={`mailto:${journal.editorialEmail}`} className="underline decoration-[#D8FD34] decoration-2 underline-offset-4">
                {journal.editorialEmail}
              </a>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:col-span-7">
          <div className="space-y-2">
            <h3 className="font-sans text-[11px] font-bold uppercase tracking-[0.06em] text-[#050505]">
              Journal
            </h3>
            <ul className="space-y-1.5 font-body text-xs text-[#525252]">
              <li><Link href={base} className="hover:text-[#050505] hover:underline">Journal Home</Link></li>
              <li><Link href={`${base}/about`} className="hover:text-[#050505] hover:underline">About</Link></li>
              <li><Link href={`${base}/aim-and-scope`} className="hover:text-[#050505] hover:underline">Aims &amp; Scope</Link></li>
              <li><Link href={`${base}/editorial-board`} className="hover:text-[#050505] hover:underline">Editorial Board</Link></li>
              <li><Link href={`${base}/contact`} className="hover:text-[#050505] hover:underline">Contact</Link></li>
            </ul>
          </div>

          <div className="space-y-2">
            <h3 className="font-sans text-[11px] font-bold uppercase tracking-[0.06em] text-[#050505]">
              Publishing
            </h3>
            <ul className="space-y-1.5 font-body text-xs text-[#525252]">
              <li><Link href={`${base}/current-issue`} className="hover:text-[#050505] hover:underline">Current Issue</Link></li>
              <li><Link href={`${base}/archives`} className="hover:text-[#050505] hover:underline">Archives</Link></li>
              <li><Link href={`${base}/articles`} className="hover:text-[#050505] hover:underline">Articles</Link></li>
              <li><Link href={`${base}/author-guidelines`} className="hover:text-[#050505] hover:underline">Author Guidelines</Link></li>
              <li><Link href={`${base}/policies`} className="hover:text-[#050505] hover:underline">Policies</Link></li>
            </ul>
          </div>

          {(footerLinks.length > 0 || (footerConfig?.customLinks && footerConfig.customLinks.length > 0)) && (
            <div className="space-y-2">
              <h3 className="font-sans text-[11px] font-bold uppercase tracking-[0.06em] text-[#050505]">
                More
              </h3>
              <ul className="space-y-1.5 font-body text-xs text-[#525252]">
                {footerLinks.map((p) => {
                  const href =
                    p.isCustom || p.navigationGroup === 'main' || p.navigationGroup.startsWith('dropdown:')
                      ? `${base}/${p.baseSlug}`
                      : `${base}/policies/${p.baseSlug}`;
                  return (
                    <li key={p.baseSlug}>
                      <Link href={href} className="hover:text-[#050505] hover:underline">
                        {p.title}
                      </Link>
                    </li>
                  );
                })}
                {footerConfig?.customLinks?.map((lnk, idx) => (
                  <li key={`custom-footer-${idx}`}>
                    {lnk.openInNewTab || lnk.url.startsWith('http') ? (
                      <a
                        href={lnk.url}
                        target={lnk.openInNewTab ? '_blank' : undefined}
                        rel={lnk.openInNewTab ? 'noopener noreferrer' : undefined}
                        className="hover:text-[#050505] hover:underline"
                      >
                        {lnk.label}
                      </a>
                    ) : (
                      <Link href={lnk.url} className="hover:text-[#050505] hover:underline">
                        {lnk.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-[#E5E5E5] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 py-4 font-sans text-[11px] text-[#525252] sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <p>
            {footerConfig?.copyrightText || (
              <>
                &copy; {new Date().getFullYear()} {journal.name}.
                {journal.licenseName ? ` Licensed under ${journal.licenseName}.` : ''}
              </>
            )}
          </p>
          <p>
            Published on{' '}
            <Link href="/" className="font-semibold text-[#050505] hover:underline">
              XIERF Academic Publishing
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
