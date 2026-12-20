import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Compass,
  GraduationCap,
  Handshake,
  Lightbulb,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import { ANNOUNCEMENT_TYPE_LABELS } from '@ijfma/shared-types';
import {
  formatDate,
  getAnnouncements,
  listCallsForPapers,
  listSpecialIssues,
} from '@/lib/api';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { AnnouncementImage } from '@/components/AnnouncementImage';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Initiatives',
  description:
    'XIERF initiatives across academic publishing, calls for papers, special issues, scholarly events, and institutional collaborations.',
};

const ACTIVITY_AREAS = [
  {
    icon: BookOpen,
    title: 'Academic Publishing Ecosystem',
    desc: 'Supporting independent peer-reviewed journals with dedicated editorial pages, policies, issues, and article discovery.',
  },
  {
    icon: Compass,
    title: 'Thematic Research Calls',
    desc: 'Coordinating open calls for papers and interdisciplinary special issues across journals published under XIERF.',
  },
  {
    icon: GraduationCap,
    title: 'Author & Editorial Guidance',
    desc: 'Sharing transparent workflows, publishing best practices, and scholarly commentary through XIERF Blogs.',
  },
  {
    icon: Lightbulb,
    title: 'Innovation & Emerging Domains',
    desc: 'Enabling scholarly communities to propose and lead special issues around emerging scientific challenges.',
  },
  {
    icon: Handshake,
    title: 'Institutional Engagement',
    desc: 'Collaborating with educators, researchers, and academic organizations exploring scholarly publishing initiatives.',
  },
];

export default async function InitiativesPage() {
  const [calls, specialIssues, announcements] = await Promise.all([
    listCallsForPapers(),
    listSpecialIssues(),
    getAnnouncements(8),
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-10 border-b border-[#E5E5E5] pb-6">
        <Breadcrumbs
          items={[
            { label: 'Home', href: '/' },
            { label: 'Initiatives', href: '/initiatives' },
          ]}
        />
        <h1 className="mt-3 font-display text-3xl font-medium tracking-[-0.015em] text-[#050505] sm:text-[2.5rem]">
          XIERF Initiatives
        </h1>
        <p className="mt-2 max-w-2xl font-body text-base text-[#525252]">
          Explore XIERF&rsquo;s institutional activity areas, active calls for papers, special issues, and scholarly announcements.
        </p>
      </div>

      {/* Activity areas */}
      <section className="mb-14">
        <h2 className="font-display text-2xl font-medium text-[#050505]">Core Activity Areas</h2>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ACTIVITY_AREAS.map((area) => {
            const Icon = area.icon;
            return (
              <div key={area.title} className="atomato-card flex flex-col gap-3 p-5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#050505] text-[#D8FD34]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <h3 className="font-display text-lg font-medium text-[#050505]">{area.title}</h3>
                <p className="font-body text-sm leading-relaxed text-[#525252]">{area.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Calls for Papers */}
      <section className="mb-14 border-t border-[#E5E5E5] pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-sans text-xs font-bold uppercase tracking-[0.04em] text-[#5F7200]">Open Submissions</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#050505]">Calls for Papers</h2>
          </div>
          <Link href="/calls-for-papers" className="atomato-btn-link">
            <span>View All Calls</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {calls.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {calls.slice(0, 6).map((call) => (
              <article key={call.id} className="atomato-card flex flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 font-sans text-[11px] font-medium uppercase tracking-[0.04em]">
                    <span className="rounded-full bg-[#050505] px-2.5 py-0.5 text-[#D8FD34]">
                      {call.journal?.acronym || 'XIERF'}
                    </span>
                    {call.submissionDeadline && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#FF3B30]/10 px-2.5 py-0.5 text-[#FF3B30]">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        {formatDate(call.submissionDeadline)}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-medium text-[#050505]">{call.title}</h3>
                  {call.description && (
                    <p className="font-body text-sm text-[#525252] line-clamp-3">{call.description}</p>
                  )}
                </div>
                {call.journal?.slug && (
                  <Link
                    href={`/journals/${call.journal.slug}`}
                    className="mt-4 inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505] hover:underline"
                  >
                    Visit {call.journal.acronym || 'Journal'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-8 text-center">
            <Megaphone className="mx-auto h-7 w-7 text-[#050505]" aria-hidden="true" />
            <p className="mt-2 font-body text-sm text-[#525252]">No active calls for papers are currently published.</p>
          </div>
        )}
      </section>

      {/* Special Issues */}
      <section className="mb-14 border-t border-[#E5E5E5] pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-sans text-xs font-bold uppercase tracking-[0.04em] text-[#5F7200]">Thematic Collections</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#050505]">Special Issues</h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/contact" className="atomato-btn-secondary">
              Propose a Special Issue
            </Link>
            <Link href="/special-issues" className="atomato-btn-link">
              <span>All Special Issues</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        {specialIssues.length > 0 ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {specialIssues.slice(0, 6).map((si) => (
              <Link
                key={si.id}
                href={`/special-issues/${si.slug}`}
                className="atomato-card group flex flex-col justify-between p-5 hover:border-[#050505]"
              >
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#D8FD34] px-2.5 py-0.5 font-sans text-[11px] font-bold uppercase text-[#050505]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    Special Issue
                  </span>
                  <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">
                    {si.title}
                  </h3>
                  {si.description && (
                    <p className="font-body text-sm text-[#525252] line-clamp-3">{si.description}</p>
                  )}
                </div>
                <span className="mt-4 inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505]">
                  View Details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-8 text-center">
            <Sparkles className="mx-auto h-7 w-7 text-[#050505]" aria-hidden="true" />
            <p className="mt-2 font-body text-sm text-[#525252]">
              No active special issues are listed right now. Researchers may contact us to propose a new thematic issue.
            </p>
          </div>
        )}
      </section>

      {/* News & Events */}
      <section className="border-t border-[#E5E5E5] pt-10">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-sans text-xs font-bold uppercase tracking-[0.04em] text-[#5F7200]">Updates</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#050505]">News &amp; Events</h2>
          </div>
          <Link href="/news" className="atomato-btn-link">
            <span>View All News</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {announcements.length > 0 ? (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {announcements.map((item) => (
              <article key={item.id} className="atomato-card">
                <AnnouncementImage imageUrl={item.imageUrl} title={item.title} />
                <p className="mt-2 inline-block rounded-full bg-[#050505] px-2.5 py-0.5 font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#D8FD34]">
                  {ANNOUNCEMENT_TYPE_LABELS[item.type] || item.type}
                </p>
                <h3 className="mt-2 font-display text-base font-medium text-[#050505]">{item.title}</h3>
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-8 text-center">
            <p className="font-body text-sm text-[#525252]">No announcements are currently published.</p>
          </div>
        )}
      </section>
    </div>
  );
}
