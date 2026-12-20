import { notFound } from 'next/navigation';
import { getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalAboutPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="about" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="space-y-4 rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">About the Journal</h2>
          <p className="font-body text-base leading-relaxed text-ink">
            {journal.fullDescription ||
              journal.shortDescription ||
              `${journal.name} (${journal.acronym}, ${journal.standardAbbreviation}) is managed on our central scholarly publishing platform. Full editorial overview details will be published once supplied by the journal office.`}
          </p>
          {journal.indexingInfo && (
            <div className="border-t border-border-hairline pt-4">
              <h3 className="font-sans text-xs font-semibold uppercase tracking-[0.06em] text-navy-900">
                Verified Indexing Information
              </h3>
              <p className="mt-1.5 font-body text-sm text-ink-muted">{journal.indexingInfo}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
