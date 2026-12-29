import { ExternalLink, Newspaper } from 'lucide-react';
import { ANNOUNCEMENT_TYPE_LABELS } from '@ijfma/shared-types';
import { formatDate, getAnnouncements } from '@/lib/api';
import { safeHref } from '@/lib/urls';
import { SafeLink } from '@/components/SafeLink';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { AnnouncementImage } from '@/components/AnnouncementImage';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'News & Announcements',
  description: 'Publisher-wide and journal-specific news, launch notices, and editorial announcements.',
};

export default async function NewsPage() {
  const announcements = await getAnnouncements(30);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'News & Announcements', href: '/news' },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          News &amp; Announcements
        </h1>
        <p className="mt-2 font-body text-base text-ink-muted">
          Official editorial announcements, new issue releases, and publishing notices.
        </p>
      </div>

      {announcements.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-12 text-center">
          <Newspaper className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
            No announcements are currently published.
          </h2>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {announcements.map((item) => (
            <article key={item.id} className="rounded border border-border-hairline bg-white p-6">
              <AnnouncementImage imageUrl={item.imageUrl} title={item.title} />
              <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
                {ANNOUNCEMENT_TYPE_LABELS[item.type] || item.type}
                {item.expiresAt ? ` · Until ${formatDate(item.expiresAt)}` : ''}
              </p>
              <h2 className="mt-1.5 font-serif text-xl font-semibold text-navy-950">
                {item.title}
              </h2>
              <p className="mt-2 font-body text-sm leading-relaxed text-ink-muted">
                {item.description}
              </p>
              {safeHref(item.linkUrl) && (
                <SafeLink
                  href={item.linkUrl}
                  openInNewTab
                  className="mt-3 inline-flex items-center gap-1 font-sans text-xs font-medium text-accent-blue hover:underline"
                >
                  <span>Read more</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </SafeLink>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
