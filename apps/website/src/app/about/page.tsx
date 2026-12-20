import Link from 'next/link';
import { ArrowRight, BookOpen, ShieldCheck, Users } from 'lucide-react';
import { getJournalSettings, getPublisher, listPublicJournals, listPublishedPages } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'About XIERF',
  description:
    'About XIERF (Excellence, Innovation, Education, Research and Future) — an international multi-journal academic publishing platform.',
};

const PILLARS = [
  { letter: 'X', word: 'Excellence', desc: 'Rigorous peer-review standards and high editorial quality across every discipline.' },
  { letter: 'I', word: 'Innovation', desc: 'Supporting emerging technologies, interdisciplinary methods, and novel scientific inquiry.' },
  { letter: 'E', word: 'Education', desc: 'Making scholarly knowledge accessible to researchers, educators, and learners worldwide.' },
  { letter: 'R', word: 'Research', desc: 'Advancing reproducible, transparent, and ethically conducted original scholarship.' },
  { letter: 'F', word: 'Future', desc: 'Building modern publishing infrastructure for the next generation of academic discovery.' },
];

export default async function AboutXierfPage() {
  const [settings, pages, publisher, journalsRes] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
    getPublisher(),
    listPublicJournals({ limit: '12' }),
  ]);

  const publisherName = publisher?.name || 'XIERF Academic Publishing';
  const stats = publisher?.stats ?? {
    publicJournals: journalsRes.data.length,
    publishedIssues: 0,
    publishedArticles: 0,
    activeCalls: 0,
  };

  return (
    <PolicyLayout
      title="About XIERF"
      subtitle="Excellence, Innovation, Education, Research and Future — an international multi-journal academic publishing platform."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About XIERF', href: '/about' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        <section className="rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <div className="academic-prose">
            <p>
              <strong>{publisherName}</strong> is an independent, multi-journal academic publishing platform committed to advancing rigorous peer-reviewed scholarship across artificial intelligence, engineering, cyber resilience, biosciences, sustainability, law, education, humanities, and mathematical sciences.
            </p>
            <p>
              {publisher?.description ||
                'Each journal hosted on XIERF operates with its own dedicated editorial board, aims and scope, policies, volumes, issues, and publication schedule — while sharing unified publishing standards, transparent ethics policies, and modern digital discovery infrastructure.'}
            </p>
            {publisher?.tagline && (
              <>
                <h2>Our Focus</h2>
                <p>{publisher.tagline}</p>
              </>
            )}
            <h2>Platform Overview</h2>
            <p>
              XIERF provides common publishing policies and ethics guidelines applicable across the platform. Individual journals maintain their own editorial boards, submission addresses, APC terms, and journal-specific policies, which are displayed directly on each journal&rsquo;s dedicated page.
            </p>
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-[#E5E5E5] pt-6 sm:grid-cols-4">
            <div className="rounded-[8px] bg-[#F7F7F7] p-3">
              <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">Active Journals</dt>
              <dd className="mt-1 font-display text-2xl font-medium text-[#050505]">{stats.publicJournals}</dd>
            </div>
            <div className="rounded-[8px] bg-[#F7F7F7] p-3">
              <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">Published Issues</dt>
              <dd className="mt-1 font-display text-2xl font-medium text-[#050505]">{stats.publishedIssues}</dd>
            </div>
            <div className="rounded-[8px] bg-[#F7F7F7] p-3">
              <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#525252]">Published Articles</dt>
              <dd className="mt-1 font-display text-2xl font-medium text-[#050505]">{stats.publishedArticles}</dd>
            </div>
            <div className="rounded-[8px] bg-[#050505] p-3 text-white">
              <dt className="font-sans text-[11px] font-medium uppercase tracking-[0.04em] text-[#D8FD34]">Active Calls</dt>
              <dd className="mt-1 font-display text-2xl font-medium text-white">{stats.activeCalls}</dd>
            </div>
          </dl>
        </section>

        <section className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-6 md:p-8">
          <h2 className="font-display text-2xl font-medium text-[#050505]">What XIERF Stands For</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {PILLARS.map((p) => (
              <div key={p.letter} className="rounded-[12px] border border-[#E5E5E5] bg-white p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#050505] font-display text-sm font-bold text-[#D8FD34]">
                  {p.letter}
                </span>
                <h3 className="mt-3 font-sans text-sm font-bold text-[#050505]">{p.word}</h3>
                <p className="mt-1 font-body text-xs leading-relaxed text-[#525252]">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Link href="/journals" className="atomato-card group space-y-2 p-5 transition hover:border-[#050505]">
            <BookOpen className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">Browse Journals</h3>
            <p className="font-body text-xs text-[#525252]">Explore published journals, their editorial boards, and current issues.</p>
          </Link>
          <Link href="/policies/publication-ethics" className="atomato-card group space-y-2 p-5 transition hover:border-[#050505]">
            <ShieldCheck className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">Common Policies</h3>
            <p className="font-body text-xs text-[#525252]">Read XIERF-wide publication ethics, peer-review, and integrity policies.</p>
          </Link>
          <Link href="/blogs" className="atomato-card group space-y-2 p-5 transition hover:border-[#050505]">
            <Users className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">XIERF Blogs</h3>
            <p className="font-body text-xs text-[#525252]">Insights, editorial updates, and publishing guides from our team.</p>
          </Link>
        </section>

        <div className="flex flex-wrap gap-3">
          <Link href="/journals" className="atomato-btn-primary">
            <span>Explore Journals</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/contact" className="atomato-btn-secondary">
            Contact Editorial Office
          </Link>
        </div>
      </div>
    </PolicyLayout>
  );
}
