import { notFound } from 'next/navigation';
import { ExternalLink, Mail, Users } from 'lucide-react';
import { EDITORIAL_ROLE_LABELS, EDITORIAL_ROLE_ORDER } from '@ijfma/shared-types';
import { getJournalBoard, getPublicJournal } from '@/lib/api';
import { mailtoHref, orcidHref } from '@/lib/urls';
import { JournalSubNav } from '@/components/JournalSubNav';
import { EditorialProfileImage } from '@/components/EditorialProfileImage';

export const dynamic = 'force-dynamic';

export default async function JournalEditorialBoardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const journal = await getPublicJournal(slug);
  if (!journal) notFound();
  const members = await getJournalBoard(slug);

  const grouped = EDITORIAL_ROLE_ORDER.map((role) => ({
    role,
    label: EDITORIAL_ROLE_LABELS[role],
    members: members.filter((m) => m.role === role),
  })).filter((g) => g.members.length > 0);

  return (
    <div>
      <JournalSubNav journal={journal} active="editorial-board" />
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {grouped.length === 0 ? (
          <div className="rounded border border-border-hairline bg-surface p-10 text-center">
            <Users className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
            <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
              Editorial board information will be announced by the journal.
            </h2>
          </div>
        ) : (
          <div className="space-y-10">
            {grouped.map((g) => (
              <section key={g.role} className="space-y-4">
                <h2 className="border-b border-border-hairline pb-2 font-serif text-2xl font-semibold text-navy-950">
                  {g.label}
                </h2>
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                  {g.members.map((m) => (
                    <article key={m.id} className="rounded border border-border-hairline bg-white p-6">
                      <div className="flex items-start gap-4">
                        <EditorialProfileImage photoUrl={m.photoUrl} fullName={m.fullName} size="md" />
                        <div className="min-w-0">
                          <h3 className="font-serif text-lg font-semibold text-navy-950">{m.fullName}</h3>
                          {m.academicDesignation && (
                            <p className="font-sans text-xs font-medium text-gold-600">{m.academicDesignation}</p>
                          )}
                          {(m.department || m.institution || m.country) && (
                            <p className="mt-1 font-body text-sm text-ink-muted">
                              {[m.department, m.institution, m.country].filter(Boolean).join(' · ')}
                            </p>
                          )}
                          <div className="mt-3 flex flex-wrap gap-3 font-sans text-xs">
                            {orcidHref(m.orcidUrl) && (
                              <a href={orcidHref(m.orcidUrl) ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent-blue hover:underline">
                                ORCID <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              </a>
                            )}
                            {mailtoHref(m.publicEmail) && (
                              <a href={mailtoHref(m.publicEmail) ?? undefined} className="inline-flex items-center gap-1 text-navy-900 hover:underline">
                                <Mail className="h-3 w-3" aria-hidden="true" /> Email
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
