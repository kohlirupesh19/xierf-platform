import Link from 'next/link';
import { ArrowRight, BookOpen, Users } from 'lucide-react';
import { getJournalSettings, listPublicJournals, listMainWebsitePolicies } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Editorial Boards by Journal',
  description:
    'Each journal published under XIERF maintains its own independent Editorial Board. Select a journal to view its editorial team.',
};

export default async function EditorialTeamNoticePage() {
  const [settings, pages, journalsRes] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
    listPublicJournals({ limit: '24' }),
  ]);

  return (
    <PolicyLayout
      title="Editorial Boards by Journal"
      subtitle="Editorial boards are managed independently by each journal published on XIERF."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'Journals', href: '/journals' },
        { label: 'Editorial Boards', href: '/editorial-team' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-6">
        <div className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-6 md:p-8">
          <Users className="h-8 w-8 text-[#050505]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-2xl font-medium text-[#050505]">
            Editorial boards exist on individual journal pages
          </h2>
          <p className="mt-2 max-w-2xl font-body text-sm leading-relaxed text-[#525252]">
            XIERF is a multi-journal publishing organization. Rather than listing a single global editorial board here, every journal maintains and publishes its own verified Editorial Board directly inside its journal page.
          </p>
          <div className="mt-5">
            <Link href="/journals" className="atomato-btn-primary">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Browse Journals</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        {journalsRes.data.length > 0 && (
          <section className="space-y-4">
            <h3 className="font-display text-xl font-medium text-[#050505]">
              Select a journal to view its Editorial Board
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {journalsRes.data.map((j) => (
                <Link
                  key={j.id}
                  href={`/journals/${j.slug}/editorial-board`}
                  className="atomato-card group flex items-center justify-between gap-4 p-4 hover:border-[#050505]"
                >
                  <div className="min-w-0">
                    <span className="inline-block rounded-full bg-[#050505] px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-[0.04em] text-[#D8FD34]">
                      {j.acronym}
                    </span>
                    <p className="mt-1.5 font-display text-base font-medium text-[#050505] group-hover:underline line-clamp-2">
                      {j.name}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[#525252] group-hover:text-[#050505]" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </PolicyLayout>
  );
}
