import Link from 'next/link';
import {
  getPublicPageHref,
  type JournalSettingsPublic,
  type PublicPageNavItem,
} from '@ijfma/shared-types';
import { CookieSettingsButton } from './CookieSettingsButton';

export function JournalFooter({
  settings,
  pages = [],
}: {
  settings: JournalSettingsPublic;
  pages?: PublicPageNavItem[];
}) {
  const year = new Date().getFullYear();
  const socialEntries = Object.entries(settings.socialLinks || {}).filter(([, url]) => Boolean(url));
  const policyFooterPages = pages
    .filter((p) => p.category === 'POLICY' || p.category === 'GENERAL')
    .sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title));

  return (
    <footer className="mt-16 w-full border-t border-[#E5E5E5] bg-[#F6F6F6] text-[#050505]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 border-b border-[#E5E5E5] pb-12 md:grid-cols-12">
          {/* Left Identity */}
          <div className="space-y-4 md:col-span-5">
            <Link href="/" className="inline-block">
              <img
                src="/images/branding/xierf-logo.svg"
                alt="XIERF Academic Publishing"
                width={420}
                height={100}
                loading="lazy"
                decoding="async"
                className="h-12 w-auto object-contain sm:h-14"
              />
            </Link>
            <p className="max-w-md font-body text-[14px] leading-[21px] text-[#525252]">
              <strong className="font-semibold text-[#050505]">XIERF</strong> — Excellence, Innovation, Education, Research and Future. An international multi-journal academic publishing platform supporting peer-reviewed scholarly journals, structured metadata, and transparent editorial standards.
            </p>
            <div className="space-y-1 pt-1 font-sans text-[12px] text-[#525252]">
              <p>
                Publisher: <strong className="font-semibold text-[#050505]">Xilvora Ink Pvt Ltd</strong>
              </p>
              {(settings.editorialEmail || settings.journalEmail) && (
                <p>
                  Editorial Office:{' '}
                  <a
                    href={`mailto:${settings.editorialEmail || settings.journalEmail}`}
                    className="font-medium text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4"
                  >
                    {settings.editorialEmail || settings.journalEmail}
                  </a>
                </p>
              )}
            </div>
          </div>

          {/* Right Directory Columns */}
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 md:col-span-7">
            <div className="space-y-3">
              <h2 className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                Journals
              </h2>
              <ul className="space-y-2 font-body text-[14px] text-[#525252]">
                <li><Link href="/journals" className="hover:text-[#050505] hover:underline">Active Journals</Link></li>
                <li><Link href="/journals/compare" className="hover:text-[#050505] hover:underline">Compare Journals</Link></li>
                <li><Link href="/calls-for-papers" className="hover:text-[#050505] hover:underline">Calls for Papers</Link></li>
                <li><Link href="/special-issues" className="hover:text-[#050505] hover:underline">Special Issues</Link></li>
                <li><Link href="/articles" className="hover:text-[#050505] hover:underline">Latest Articles</Link></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                Services
              </h2>
              <ul className="space-y-2 font-body text-[14px] text-[#525252]">
                <li><Link href="/author-guidelines" className="hover:text-[#050505] hover:underline">Author Guidelines</Link></li>
                <li><Link href="/manuscript-preparation" className="hover:text-[#050505] hover:underline">Manuscript Preparation</Link></li>
                <li><Link href="/apc" className="hover:text-[#050505] hover:underline">APC &amp; Charges</Link></li>
                <li><Link href="/policies/publication-ethics" className="hover:text-[#050505] hover:underline">Publication Policies</Link></li>
                <li><Link href="/search" className="hover:text-[#050505] hover:underline">Search Repository</Link></li>
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="font-sans text-[12px] font-bold uppercase tracking-[0.04em] text-[#050505]">
                About XIERF
              </h2>
              <ul className="space-y-2 font-body text-[14px] text-[#525252]">
                <li><Link href="/about" className="hover:text-[#050505] hover:underline">About Us</Link></li>
                <li><Link href="/news" className="hover:text-[#050505] hover:underline">News &amp; Events</Link></li>
                <li><Link href="/editorial-team" className="hover:text-[#050505] hover:underline">Advisory Board</Link></li>
                <li><Link href="/aim-and-scope" className="hover:text-[#050505] hover:underline">Research Disciplines</Link></li>
                <li><Link href="/contact" className="hover:text-[#050505] hover:underline">Contact Us</Link></li>
              </ul>
              {socialEntries.length > 0 && (
                <div className="flex flex-wrap gap-3 pt-1 font-sans text-[12px]">
                  {socialEntries.map(([name, url]) => (
                    <a
                      key={name}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="capitalize text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4"
                    >
                      {name}
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Legal & License Row */}
        <div className="flex flex-col items-start justify-between gap-4 pt-6 font-sans text-[12px] text-[#525252] sm:flex-row sm:items-center">
          <p>
            &copy; {year} XIERF (Excellence, Innovation, Education, Research and Future) &middot; Published by Xilvora Ink Pvt Ltd. Individual journal policies and licenses apply per journal.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {policyFooterPages.length > 0 ? (
              policyFooterPages.map((p) => (
                <Link
                  key={p.id}
                  href={getPublicPageHref(p.slug)}
                  className="hover:text-[#050505] hover:underline"
                >
                  {p.title}
                </Link>
              ))
            ) : (
              <>
                <Link href="/policies/privacy-policy" className="hover:text-[#050505] hover:underline">Privacy Policy</Link>
                <Link href="/policies/copyright-and-licensing" className="hover:text-[#050505] hover:underline">Copyright &amp; Licensing</Link>
                <Link href="/policies/open-access-policy" className="hover:text-[#050505] hover:underline">Open Access Policy</Link>
                <Link href="/policies/disclaimer" className="hover:text-[#050505] hover:underline">Disclaimer</Link>
              </>
            )}
            <CookieSettingsButton />
          </div>
        </div>
      </div>
    </footer>
  );
}
