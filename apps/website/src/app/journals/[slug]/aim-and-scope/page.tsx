import { notFound } from 'next/navigation';
import { getPublicJournal } from '@/lib/api';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalAimScopePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="aim-and-scope" />
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
        <section className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Aims</h2>
          <p className="mt-2 whitespace-pre-line font-body text-base leading-relaxed text-ink">
            {journal.aims || 'Journal aims will be published once finalized by the editorial office.'}
          </p>
        </section>

        <section className="rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Scope</h2>
          <p className="mt-2 whitespace-pre-line font-body text-base leading-relaxed text-ink">
            {journal.scope || 'Detailed subject scope areas will be published once finalized by the editorial office.'}
          </p>
          {journal.subjectCategories.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2 border-t border-border-hairline pt-4">
              {journal.subjectCategories.map((c) => (
                <span key={c} className="rounded border border-border-hairline bg-surface px-3 py-1 font-sans text-xs font-medium text-navy-900">
                  {c}
                </span>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
