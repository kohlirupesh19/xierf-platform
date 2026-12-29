import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getIssueBySlug, getJournalSettings, SITE_URL } from '@/lib/api';
import { publicationBreadcrumbs, publicationIdentity } from '@/lib/publication-identity';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { IssueDetailView } from '@/components/IssueDetailView';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [settings, issue] = await Promise.all([getJournalSettings(), getIssueBySlug(slug)]);
  if (!issue) return { title: 'Issue Not Found' };
  return {
    title: `Vol. ${issue.volumeNumber}, Issue ${issue.issueNumber}: ${issue.title}`,
    description: issue.description || `Published issue of ${publicationIdentity(issue.journal, settings).name} (${issue.publicationYear}).`,
    alternates: { canonical: `${SITE_URL}/issue/${issue.slug}` },
  };
}

export default async function IssueDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [settings, issue] = await Promise.all([
    getJournalSettings(),
    getIssueBySlug(slug),
  ]);

  if (!issue) notFound();
  const identity = publicationIdentity(issue.journal, settings);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-8 border-b border-border-hairline pb-6">
        <Breadcrumbs
          items={[
            ...publicationBreadcrumbs(identity),
            { label: 'Archives', href: `${identity.homeHref ?? ''}/archives` },
            {
              label: `Vol. ${issue.volumeNumber}, Issue ${issue.issueNumber} (${issue.publicationYear})`,
              href: `/issue/${issue.slug}`,
            },
          ]}
        />
        <h1 className="mt-3 font-serif text-3xl font-semibold tracking-[-0.015em] text-navy-950 sm:text-[2rem]">
          Volume {issue.volumeNumber}, Issue {issue.issueNumber} ({issue.publicationYear})
        </h1>
      </div>

      <IssueDetailView
        issue={issue}
        settings={settings}
        badgeLabel={`Vol. ${issue.volumeNumber}, Issue ${issue.issueNumber}`}
      />
    </div>
  );
}
