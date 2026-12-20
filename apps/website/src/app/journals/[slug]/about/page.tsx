import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, BookOpen, Compass, Users } from 'lucide-react';
import { getJournalPolicyPage, getPublicJournal } from '@/lib/api';
import { sanitizeHtml } from '@/lib/sanitize';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) return { title: 'About the Journal' };
  return {
    title: `About ${journal.acronym} — ${journal.name}`,
    description: journal.shortDescription || `About ${journal.name} (${journal.acronym}).`,
  };
}

export default async function JournalAboutPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [journal, aboutOverride] = await Promise.all([
    getPublicJournal(slug),
    getJournalPolicyPage(slug, 'about-the-journal'),
  ]);
  if (!journal) notFound();

  const specs: Array<{ label: string; value: string }> = [
    { label: 'Journal Name', value: journal.name },
    { label: 'Acronym', value: journal.acronym },
    { label: 'ISO 4 Abbreviation', value: journal.standardAbbreviation },
    ...(journal.issnOnline ? [{ label: 'e-ISSN (Online)', value: journal.issnOnline }] : []),
    ...(journal.issnPrint ? [{ label: 'ISSN (Print)', value: journal.issnPrint }] : []),
    ...(journal.doiPrefix ? [{ label: 'DOI Prefix', value: journal.doiPrefix }] : []),
    ...(journal.publishingModel ? [{ label: 'Publishing Model', value: journal.publishingModel }] : []),
    ...(journal.publicationFrequency ? [{ label: 'Frequency', value: journal.publicationFrequency }] : []),
    ...(journal.peerReviewModel ? [{ label: 'Peer Review', value: journal.peerReviewModel }] : []),
    ...(journal.publicationLanguage ? [{ label: 'Language', value: journal.publicationLanguage }] : []),
    ...(journal.editorInChiefName ? [{ label: 'Editor-in-Chief', value: journal.editorInChiefName }] : []),
  ];

  const hasCustomAbout = aboutOverride?.sourceType === 'override' && Boolean(aboutOverride.contentHtml);

  return (
    <div>
      <JournalSubNav journal={journal} active="about" />
      <div className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
        {/* Journal-specific About Content ONLY (no XIERF org content) */}
        <article className="space-y-4 rounded-[12px] border border-[#E5E5E5] bg-white p-6 md:p-8">
          <h2 className="font-display text-2xl font-medium text-[#050505] sm:text-3xl">
            About {journal.acronym}
          </h2>
          {hasCustomAbout ? (
            <div
              className="academic-prose"
              dangerouslySetInnerHTML={{ __html: sanitizeHtml(aboutOverride!.contentHtml) }}
            />
          ) : (
            <p className="font-body text-base leading-relaxed text-[#303030]">
              {journal.fullDescription ||
                journal.shortDescription ||
                `${journal.name} (${journal.acronym}) is a peer-reviewed journal. Additional journal overview information will be published here by the editorial office.`}
            </p>
          )}
          {journal.indexingInfo && (
            <div className="border-t border-[#E5E5E5] pt-4">
              <h3 className="font-sans text-xs font-bold uppercase tracking-[0.06em] text-[#050505]">
                Verified Indexing Information
              </h3>
              <p className="mt-1.5 font-body text-sm text-[#525252]">{journal.indexingInfo}</p>
            </div>
          )}
        </article>

        {/* Journal Specifications (verified fields only) */}
        <section className="rounded-[12px] border border-[#E5E5E5] bg-[#F7F7F7] p-6 md:p-8">
          <h3 className="font-display text-xl font-medium text-[#050505]">
            Journal Specifications
          </h3>
          <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {specs.map((spec) => (
              <div key={spec.label} className="rounded-[8px] border border-[#E5E5E5] bg-white p-3.5">
                <dt className="font-sans text-[11px] font-semibold uppercase tracking-[0.04em] text-[#525252]">
                  {spec.label}
                </dt>
                <dd className="mt-1 font-sans text-sm font-medium text-[#050505]">{spec.value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Journal-Scoped Shortcuts */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Link
            href={`/journals/${journal.slug}/aim-and-scope`}
            className="atomato-card group space-y-2 p-5 hover:border-[#050505]"
          >
            <Compass className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">
              Aims &amp; Scope
            </h3>
            <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-[#525252]">
              Explore <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>

          <Link
            href={`/journals/${journal.slug}/editorial-board`}
            className="atomato-card group space-y-2 p-5 hover:border-[#050505]"
          >
            <Users className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">
              Editorial Board
            </h3>
            <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-[#525252]">
              View Board <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>

          <Link
            href={`/journals/${journal.slug}/author-guidelines`}
            className="atomato-card group space-y-2 p-5 hover:border-[#050505]"
          >
            <BookOpen className="h-5 w-5 text-[#050505]" aria-hidden="true" />
            <h3 className="font-display text-base font-medium text-[#050505] group-hover:underline">
              Author Guidelines
            </h3>
            <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-[#525252]">
              Read Guide <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        </section>
      </div>
    </div>
  );
}
