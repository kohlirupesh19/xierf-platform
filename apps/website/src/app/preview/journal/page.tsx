import { getPreviewByToken } from '@/lib/api';
import { PreviewNotice } from '@/components/PreviewNotice';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Draft Journal Preview',
  robots: { index: false, follow: false },
};

export default async function PreviewJournalPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) return <PreviewNotice kind="journal" hasToken={false} />;

  const data = await getPreviewByToken(token);
  if (data?.kind !== 'journal') return <PreviewNotice kind="journal" hasToken />;

  const { journal } = data;
  const facts = [
    { label: 'e-ISSN', value: journal.issnOnline },
    { label: 'ISSN', value: journal.issnPrint },
    { label: 'Publishing Model', value: journal.publishingModel },
    { label: 'Frequency', value: journal.publicationFrequency },
    { label: 'Peer Review', value: journal.peerReviewModel },
    { label: 'Editor-in-Chief', value: journal.editorInChiefName },
    { label: 'License', value: journal.licenseName },
  ].filter((fact) => Boolean(fact.value));
  const sections = [
    { heading: 'About', body: journal.fullDescription || journal.shortDescription },
    { heading: 'Aims', body: journal.aims },
    { heading: 'Scope', body: journal.scope },
    { heading: 'Submission Instructions', body: journal.submissionInstructions },
  ].filter((section) => Boolean(section.body));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div
        role="status"
        className="rounded border border-gold-500 bg-gold-100 px-4 py-2.5 text-center font-sans text-xs font-medium text-navy-900"
      >
        ADMINISTRATOR DRAFT PREVIEW ({data.status}) — Not publicly visible.
      </div>
      <p className="mt-6 font-sans text-xs font-semibold uppercase tracking-[0.06em] text-ink-muted">
        {journal.acronym} &middot; {journal.standardAbbreviation}
      </p>
      <h1 className="mt-1 font-serif text-3xl font-semibold text-navy-950">{journal.name}</h1>
      <dl className="mt-6 grid grid-cols-1 gap-3 rounded border border-border-hairline bg-surface p-5 font-sans text-sm sm:grid-cols-2">
        {facts.map((fact) => (
          <div key={fact.label}>
            <dt className="text-xs text-ink-muted">{fact.label}</dt>
            <dd className="font-medium text-ink">{fact.value}</dd>
          </div>
        ))}
      </dl>
      {sections.map((section) => (
        <section key={section.heading} className="mt-6">
          <h2 className="font-serif text-xl font-semibold text-navy-950">{section.heading}</h2>
          <p className="mt-2 whitespace-pre-line font-body text-sm leading-relaxed text-ink">{section.body}</p>
        </section>
      ))}
    </div>
  );
}
