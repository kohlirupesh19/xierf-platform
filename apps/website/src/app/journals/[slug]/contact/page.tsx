import { notFound } from 'next/navigation';
import { getPublicJournal } from '@/lib/api';
import { mailtoHref } from '@/lib/urls';
import { JournalSubNav } from '@/components/JournalSubNav';

export const dynamic = 'force-dynamic';

export default async function JournalContactPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();

  return (
    <div>
      <JournalSubNav journal={journal} active="contact" />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="space-y-4 rounded border border-border-hairline bg-white p-6 md:p-8">
          <h2 className="font-serif text-2xl font-semibold text-navy-950">Editorial Contact</h2>
          {journal.editorialEmail || journal.contactInfo ? (
            <div className="space-y-3 font-body text-base text-ink">
              {journal.editorialEmail && (
                <p>
                  <strong>Editorial Office:</strong>{' '}
                  <a href={mailtoHref(journal.editorialEmail) ?? undefined} className="text-accent-blue hover:underline">
                    {journal.editorialEmail}
                  </a>
                </p>
              )}
              {journal.contactInfo && <p className="whitespace-pre-line">{journal.contactInfo}</p>}
            </div>
          ) : (
            <p className="font-body text-sm text-ink-muted">
              Editorial contact details for this journal will be published once configured by the editorial office.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
