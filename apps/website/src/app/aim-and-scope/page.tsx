import {
  ARTICLE_TYPE_DESCRIPTIONS,
  RESEARCH_SCOPE_CATEGORIES,
} from '@ijfma/shared-types';
import { getJournalSettings, listMainWebsitePolicies } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';
import { ResearchDomainImage } from '@/components/ResearchDomainImage';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Aim and Scope',
  description: 'Aims, research scope categories, accepted article types, and out-of-scope policy of IJFMA.',
};

export default async function AimAndScopePage() {
  const [settings, pages] = await Promise.all([
    getJournalSettings(),
    listMainWebsitePolicies(),
  ]);

  return (
    <PolicyLayout
      title="Aim and Scope"
      subtitle="Research domains, scholarly standards, accepted manuscript categories, and interdisciplinary priorities."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About', href: '/about' },
        { label: 'Aim and Scope', href: '/aim-and-scope' },
      ]}
      settings={settings}
      pages={pages}
    >
      <div className="space-y-10">
        {/* Aim */}
        <section className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Journal Aim</h2>
          <p className="mt-3 max-w-[70ch] font-body text-base leading-relaxed text-ink">
            The <strong>{settings.journalName} ({settings.journalAbbreviation})</strong> provides an international platform for publishing original scientific contributions in frontier artificial intelligence models, autonomous intelligent agents, advanced machine learning, generative systems, intelligent computing, and next-generation computational technologies.
          </p>
          <ul className="mt-5 grid grid-cols-1 gap-2.5 border-t border-border-hairline pt-5 font-sans text-sm text-ink sm:grid-cols-2">
            {[
              'Novel theoretical contributions',
              'Methodological advancement',
              'Reproducible experimental research',
              'Real-world intelligent applications',
              'Responsible and trustworthy AI',
              'Interdisciplinary research & scientific transparency',
            ].map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Scope Categories */}
        <section aria-labelledby="scope-categories-heading" className="space-y-4">
          <h2
            id="scope-categories-heading"
            className="border-b border-border-hairline pb-2 font-serif text-2xl font-semibold text-navy-950"
          >
            Research Scope Categories
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {RESEARCH_SCOPE_CATEGORIES.map((cat) => (
              <div
                key={cat.id}
                id={cat.id}
                className="scroll-mt-28 overflow-hidden rounded border border-border-hairline bg-white"
              >
                <div className="flex items-start gap-4 border-b border-border-hairline bg-surface/60 p-4">
                  <div className="w-24 shrink-0 overflow-hidden rounded border border-border-hairline">
                    <ResearchDomainImage domainId={cat.id} />
                  </div>
                  <div className="min-w-0">
                    <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-gold-600">
                      Domain {String(cat.number).padStart(2, '0')}
                    </p>
                    <h3 className="mt-0.5 font-serif text-base font-semibold leading-snug text-navy-950">
                      {cat.title}
                    </h3>
                  </div>
                </div>
                <div className="p-5">
                  <p className="font-body text-sm text-ink-muted">{cat.summary}</p>
                  <ul className="mt-3 space-y-1 border-t border-border-hairline pt-3 font-sans text-xs text-ink">
                    {cat.topics.map((topic) => (
                      <li key={topic} className="flex items-center gap-2">
                        <span className="h-1 w-1 shrink-0 rounded-full bg-accent-blue" aria-hidden="true" />
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Accepted Manuscript Categories */}
        <section aria-labelledby="manuscript-types-heading" className="space-y-4">
          <h2
            id="manuscript-types-heading"
            className="border-b border-border-hairline pb-2 font-serif text-2xl font-semibold text-navy-950"
          >
            Accepted Manuscript Categories
          </h2>
          <div className="divide-y divide-border-hairline rounded border border-border-hairline bg-white">
            {ARTICLE_TYPE_DESCRIPTIONS.map((item) => (
              <div key={item.type} className="p-5">
                <h3 className="font-serif text-lg font-semibold text-navy-950">{item.label}</h3>
                <p className="mt-1 font-body text-sm leading-relaxed text-ink">
                  {item.description}
                </p>
                <p className="mt-2 font-sans text-xs leading-relaxed text-ink-muted">
                  <strong className="text-navy-900">Requirements:</strong> {item.requirements}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Out of Scope Guidance */}
        <section className="rounded-r border border-border-hairline border-l-2 border-l-gold-500 bg-surface p-6">
          <h2 className="font-serif text-xl font-semibold text-navy-950">
            Interdisciplinary Research &amp; Out-of-Scope Policy
          </h2>
          <p className="mt-2 font-body text-sm leading-relaxed text-ink">
            IJFMA welcomes interdisciplinary manuscripts that apply rigorous AI, machine learning, or autonomous agent methodologies to scientific, engineering, healthcare, climate, energy, or industrial challenges. Submissions lacking substantive methodological or scientific contribution, purely promotional material, or topics outside the journal&rsquo;s stated scope may be desk-rejected prior to peer review.
          </p>
        </section>
      </div>
    </PolicyLayout>
  );
}
