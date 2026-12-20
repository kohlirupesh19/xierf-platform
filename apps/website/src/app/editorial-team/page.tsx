import { ExternalLink, Mail, Users } from 'lucide-react';
import { EDITORIAL_ROLE_LABELS, EDITORIAL_ROLE_ORDER } from '@ijfma/shared-types';
import { getEditorialBoard, getJournalSettings, listPublishedPages } from '@/lib/api';
import { PolicyLayout } from '@/components/PolicyLayout';
import { EditorialProfileImage } from '@/components/EditorialProfileImage';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Editorial Board',
  description:
    'Editorial board directory for the International Journal of Frontier Models and Agents (IJFMA).',
};

export default async function EditorialTeamPage() {
  const [settings, pages, members] = await Promise.all([
    getJournalSettings(),
    listPublishedPages(),
    getEditorialBoard(),
  ]);

  const grouped = EDITORIAL_ROLE_ORDER.map((role) => ({
    role,
    label: EDITORIAL_ROLE_LABELS[role],
    members: members.filter((m) => m.role === role),
  })).filter((g) => g.members.length > 0);

  return (
    <PolicyLayout
      title="Editorial Board"
      subtitle="International editorial leadership overseeing double-anonymous peer review and scholarly standards."
      breadcrumbs={[
        { label: 'Home', href: '/' },
        { label: 'About', href: '/about' },
        { label: 'Editorial Board', href: '/editorial-team' },
      ]}
      settings={settings}
      pages={pages}
    >
      {grouped.length === 0 ? (
        <div className="rounded border border-border-hairline bg-surface p-10 text-center">
          <Users className="mx-auto h-9 w-9 text-navy-800" aria-hidden="true" />
          <h2 className="mt-3 font-serif text-xl font-semibold text-navy-950">
            Editorial board information will be announced by the journal.
          </h2>
          <p className="mx-auto mt-2 max-w-lg font-body text-sm text-ink-muted">
            Verified Editor-in-Chief, Associate Editors, Editorial Board Members, and International Advisory Board appointments will appear here once finalized and published by the editorial office.
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {grouped.map((group) => (
            <section key={group.role} aria-labelledby={`role-${group.role}`}>
              <h2
                id={`role-${group.role}`}
                className="border-b border-border-hairline pb-2 font-serif text-2xl font-semibold text-navy-950"
              >
                {group.label}
              </h2>

              <div
                className={`mt-5 grid gap-5 ${
                  group.role === 'EDITOR_IN_CHIEF'
                    ? 'grid-cols-1'
                    : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {group.members.map((m) => (
                  <article
                    key={m.id}
                    className="flex flex-col rounded border border-border-hairline bg-white p-6"
                  >
                    <div className="flex items-start gap-4">
                      <EditorialProfileImage
                        photoUrl={m.photoUrl}
                        fullName={m.fullName}
                        size="md"
                      />

                      <div className="min-w-0">
                        <span className="inline-block rounded border border-border-hairline bg-surface px-2 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-[0.05em] text-navy-800">
                          {group.label}
                        </span>
                        <h3 className="mt-1.5 font-serif text-lg font-semibold text-navy-950">
                          {m.fullName}
                        </h3>
                        {m.academicDesignation && (
                          <p className="font-sans text-xs font-medium text-gold-600">
                            {m.academicDesignation}
                          </p>
                        )}
                        {(m.department || m.institution || m.country) && (
                          <p className="mt-1 font-body text-sm text-ink-muted">
                            {[m.department, m.institution, m.country].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    {m.biography && (
                      <p className="mt-4 font-body text-sm leading-relaxed text-ink">
                        {m.biography}
                      </p>
                    )}

                    {m.researchInterests.length > 0 && (
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {m.researchInterests.map((interest) => (
                          <span
                            key={interest}
                            className="rounded border border-border-hairline bg-surface px-2.5 py-0.5 font-sans text-[11px] text-ink-muted"
                          >
                            {interest}
                          </span>
                        ))}
                      </div>
                    )}

                    {(m.orcidUrl || m.institutionalProfileUrl || m.publicEmail) && (
                      <div className="mt-auto flex flex-wrap gap-4 border-t border-border-hairline pt-4 font-sans text-xs font-medium">
                        {m.orcidUrl && (
                          <a
                            href={m.orcidUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-accent-blue hover:underline"
                          >
                            ORCID <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {m.institutionalProfileUrl && (
                          <a
                            href={m.institutionalProfileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-accent-blue hover:underline"
                          >
                            Institutional Profile{' '}
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                        {m.publicEmail && (
                          <a
                            href={`mailto:${m.publicEmail}`}
                            className="inline-flex items-center gap-1 text-navy-900 hover:underline"
                          >
                            <Mail className="h-3 w-3" aria-hidden="true" /> Email
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </PolicyLayout>
  );
}
