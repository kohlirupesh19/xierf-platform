import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Compass,
  Globe2,
  GraduationCap,
  Handshake,
  Lightbulb,
  Mail,
  Newspaper,
  Scale,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import { getJournalSettings, getPublisher, listPublicJournals, listMainWebsitePolicies } from '@/lib/api';
import { mailtoHref } from '@/lib/urls';
import { PolicyLayout } from '@/components/PolicyLayout';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'About XIERF',
  description:
    'About XIERF (Excellence, Innovation, Education, Research and Future) — an international organization and multi-journal academic publishing platform.',
};

const CORE_VALUES = [
  {
    title: 'Research Integrity',
    desc: 'Supporting transparent scholarly practices, ethical authorship, and verifiable peer-reviewed publishing across all affiliated journals.',
  },
  {
    title: 'Innovation',
    desc: 'Encouraging interdisciplinary inquiry, emerging methodologies, and modern digital publishing infrastructure.',
  },
  {
    title: 'Transparency',
    desc: 'Maintaining clear, publicly accessible policies for both the XIERF platform and each individual journal.',
  },
  {
    title: 'Academic Excellence',
    desc: 'Fostering rigorous editorial standards managed independently by each journal’s qualified editorial board.',
  },
  {
    title: 'Inclusivity',
    desc: 'Welcoming scholarly contributions from researchers, educators, and institutions across diverse geographies and disciplines.',
  },
  {
    title: 'Social Responsibility',
    desc: 'Promoting open, accessible knowledge that contributes constructively to education, industry, and society.',
  },
];

const ACTIVITIES = [
  {
    icon: BookOpen,
    title: 'Journal & Publication Initiatives',
    desc: 'Hosting independent peer-reviewed journals across engineering, computing, sciences, humanities, law, and interdisciplinary domains.',
  },
  {
    icon: Compass,
    title: 'Research & Academic Development',
    desc: 'Connecting researchers, authors, and reviewers through structured calls for papers, thematic issues, and open scholarly publishing.',
  },
  {
    icon: GraduationCap,
    title: 'Training & Skill Development',
    desc: 'Sharing editorial workflows, publishing guides, and research communication insights via XIERF Blogs and platform resources.',
  },
  {
    icon: Lightbulb,
    title: 'Innovation & Emerging Themes',
    desc: 'Facilitating special issues and scholarly dialogue around evolving scientific and technological challenges.',
  },
  {
    icon: Globe2,
    title: 'Conferences & Academic Events',
    desc: 'Publishing announcements, event updates, and scholarly calls connected with the XIERF research community.',
  },
  {
    icon: Handshake,
    title: 'Institutional Collaborations',
    desc: 'Working with academic institutions, guest editors, and editorial professionals interested in launching or advancing scholarly initiatives.',
  },
];

const ECOSYSTEM_ITEMS = [
  {
    title: 'Independent Journals',
    desc: 'Each journal maintains its own scope, editorial board, policies, volumes, issues, and submission workflow.',
    href: '/journals',
    cta: 'Browse Journals',
  },
  {
    title: 'Researchers & Authors',
    desc: 'Discover open calls for papers, special issues, and published scholarly articles across the platform.',
    href: '/calls-for-papers',
    cta: 'View Calls for Papers',
  },
  {
    title: 'Editorial Professionals',
    desc: 'Individual journal editorial boards operate autonomously within their respective journal pages.',
    href: '/journals',
    cta: 'Explore Journal Boards',
  },
  {
    title: 'XIERF Blogs & Insights',
    desc: 'Read organizational updates, publishing guides, and commentary from the XIERF team.',
    href: '/blogs',
    cta: 'Read XIERF Blogs',
  },
];

const PILLARS = [
  { letter: 'X', word: 'Excellence', desc: 'High editorial and scholarly standards across every initiative.' },
  { letter: 'I', word: 'Innovation', desc: 'Supporting emerging disciplines and modern publishing infrastructure.' },
  { letter: 'E', word: 'Education', desc: 'Advancing accessible knowledge for learners and educators worldwide.' },
  { letter: 'R', word: 'Research', desc: 'Encouraging rigorous, ethical, and reproducible scholarship.' },
  { letter: 'F', word: 'Future', desc: 'Building sustainable systems for the next generation of discovery.' },
];

export default async function AboutXierfPage() {
  const [settings, pages, publisher, journalsRes] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
    getPublisher(),
    listPublicJournals({ limit: '12' }),
  ]);

  const publisherName = publisher?.name || 'XIERF — Excellence, Innovation, Education, Research and Future';
  const contactEmail = publisher?.generalEmail || settings.journalEmail || null;
  const stats = publisher?.stats ?? {
    publicJournals: journalsRes.data.length,
    publishedIssues: 0,
    publishedArticles: 0,
    activeCalls: 0,
  };

  return (
    <PolicyLayout
      title="About XIERF"
      subtitle="Excellence, Innovation, Education, Research and Future — parent organization and multi-journal academic publishing platform."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About XIERF', href: '/about' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-8">
        {/* 1. Overview */}
        <section id="overview" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <div className="academic-prose">
            <h2>1. Institutional Overview</h2>
            <p>
              <strong>{publisherName}</strong> is an academic publishing organization and multi-journal platform dedicated to advancing scholarly research, education, and knowledge dissemination.
            </p>
            <p>
              {publisher?.description ||
                'XIERF serves as the parent platform for multiple independent peer-reviewed journals. While XIERF provides shared digital infrastructure, institutional governance, and common platform policies, each journal manages its own aims and scope, editorial board, journal-specific policies, volumes, issues, and published articles.'}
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

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {PILLARS.map((p) => (
              <div key={p.letter} className="rounded-[10px] border border-[#E5E5E5] bg-[#F7F7F7] p-4">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#050505] font-display text-sm font-bold text-[#D8FD34]">
                  {p.letter}
                </span>
                <h3 className="mt-2.5 font-sans text-sm font-bold text-[#050505]">{p.word}</h3>
                <p className="mt-1 font-body text-xs leading-relaxed text-[#525252]">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Vision & 3. Mission */}
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <section id="vision" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-white p-6">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#050505] text-[#D8FD34]">
                <Compass className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-2xl font-medium text-[#050505]">2. Vision</h2>
            </div>
            <p className="mt-4 font-body text-sm leading-relaxed text-[#404040]">
              To build a trusted, accessible, and forward-looking academic ecosystem that empowers researchers, educators, and scholarly communities to share impactful knowledge across disciplines.
            </p>
          </section>

          <section id="mission" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-white p-6">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#050505] text-[#D8FD34]">
                <Target className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="font-display text-2xl font-medium text-[#050505]">3. Mission</h2>
            </div>
            <p className="mt-4 font-body text-sm leading-relaxed text-[#404040]">
              {publisher?.tagline ||
                'To provide dependable publishing infrastructure, transparent institutional policies, and collaborative platforms that enable independent journals and scholars to advance excellence, innovation, and education.'}
            </p>
          </section>
        </div>

        {/* 4. Core Values */}
        <section id="values" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-6 md:p-8">
          <h2 className="font-display text-2xl font-medium text-[#050505]">4. Core Values</h2>
          <p className="mt-1.5 font-body text-sm text-[#525252]">
            Guiding principles that shape XIERF as an organization and publishing platform.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CORE_VALUES.map((val) => (
              <div key={val.title} className="rounded-[12px] border border-[#E5E5E5] bg-white p-4">
                <h3 className="font-sans text-sm font-bold text-[#050505]">{val.title}</h3>
                <p className="mt-1.5 font-body text-xs leading-relaxed text-[#525252]">{val.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Our Activities */}
        <section id="activities" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-medium text-[#050505]">5. Our Activities</h2>
              <p className="mt-1 font-body text-sm text-[#525252]">
                Core areas of focus across XIERF&rsquo;s academic and publishing initiatives.
              </p>
            </div>
            <Link href="/initiatives" className="inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505] underline decoration-[#D8FD34] decoration-2 underline-offset-4">
              View Initiatives <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {ACTIVITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3 rounded-[10px] border border-[#E5E5E5] bg-[#F7F7F7] p-4">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#050505] text-[#D8FD34]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="font-sans text-sm font-bold text-[#050505]">{item.title}</h3>
                    <p className="mt-1 font-body text-xs leading-relaxed text-[#525252]">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 6. Our Ecosystem */}
        <section id="ecosystem" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <h2 className="font-display text-2xl font-medium text-[#050505]">6. Our Ecosystem</h2>
          <p className="mt-1 font-body text-sm text-[#525252]">
            How XIERF connects institutional governance, independent journals, authors, and readers.
          </p>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {ECOSYSTEM_ITEMS.map((item) => (
              <Link
                key={item.title}
                href={item.href}
                className="group flex flex-col justify-between rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-5 transition hover:border-[#050505] hover:bg-white"
              >
                <div>
                  <h3 className="font-display text-lg font-medium text-[#050505] group-hover:underline">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 font-body text-xs leading-relaxed text-[#525252]">{item.desc}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 font-sans text-xs font-bold text-[#050505]">
                  {item.cta} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* 7. Governance and Organizational Structure */}
        <section id="governance" className="scroll-mt-24 rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-6 md:p-8">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#050505] text-[#D8FD34]">
              <Building2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-2xl font-medium text-[#050505]">7. Governance &amp; Organizational Structure</h2>
          </div>
          <div className="mt-4 space-y-3 font-body text-sm leading-relaxed text-[#404040]">
            <p>
              XIERF separates <strong>institutional platform governance</strong> from <strong>journal-level editorial governance</strong>:
            </p>
            <ul className="ml-5 list-disc space-y-2">
              <li>
                <strong>Parent Platform (XIERF):</strong> Maintains shared hosting infrastructure, organization-wide website policies, security standards, and institutional communications.
              </li>
              <li>
                <strong>Individual Journals:</strong> Each published journal operates independently with its own editorial board, aims and scope, submission contact, and journal-specific editorial policies.
              </li>
            </ul>
            <p className="text-xs text-[#525252]">
              Editorial boards are not listed on the main XIERF About page. To view the Editorial Board of a specific journal, visit the{' '}
              <Link href="/journals" className="font-semibold text-[#050505] underline">
                Journals Directory
              </Link>{' '}
              and open that journal&rsquo;s dedicated page.
            </p>
          </div>
        </section>

        {/* 8. Contact & Institutional Engagement */}
        <section id="contact" className="scroll-mt-24 rounded-[12px] border border-[#050505] bg-[#050505] p-6 text-white md:p-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-medium text-white">8. Contact &amp; Institutional Engagement</h2>
              <p className="max-w-xl font-body text-sm text-[#D4D4D4]">
                For institutional inquiries, journal proposals, special issue collaborations, or platform support, reach out to the XIERF office.
              </p>
              {contactEmail && (
                <p className="inline-flex items-center gap-2 font-sans text-xs font-medium text-[#D8FD34]">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <a href={mailtoHref(contactEmail) ?? undefined} className="hover:underline">
                    {contactEmail}
                  </a>
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/contact" className="atomato-btn-primary">
                <span>Contact Us</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/journals"
                className="inline-flex h-[42px] items-center justify-center rounded-full border border-[#525252] px-6 font-sans text-sm font-bold text-white transition hover:border-[#D8FD34] hover:text-[#D8FD34]"
              >
                Explore Journals
              </Link>
            </div>
          </div>
        </section>

        {/* Quick links */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Link href="/policies/privacy-policy" className="atomato-card group space-y-1.5 p-4 hover:border-[#050505]">
            <ShieldCheck className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">Common Policies</h3>
            <p className="font-body text-xs text-[#525252]">Organization-wide privacy, terms, and website policies.</p>
          </Link>
          <Link href="/journals/compare" className="atomato-card group space-y-1.5 p-4 hover:border-[#050505]">
            <Scale className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">Compare Journals</h3>
            <p className="font-body text-xs text-[#525252]">View and compare journals published on XIERF.</p>
          </Link>
          <Link href="/blogs" className="atomato-card group space-y-1.5 p-4 hover:border-[#050505]">
            <Newspaper className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">XIERF Blogs</h3>
            <p className="font-body text-xs text-[#525252]">Insights, announcements, and publishing articles.</p>
          </Link>
        </div>
      </div>
    </PolicyLayout>
  );
}
