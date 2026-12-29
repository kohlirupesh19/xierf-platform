import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Calendar, ExternalLink } from 'lucide-react';
import { formatDate, getSpecialIssue, SITE_URL } from '@/lib/api';
import { resolveSubmissionTarget } from '@/lib/urls';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { SubmissionLink } from '@/components/SubmissionLink';

export const dynamic = 'force-dynamic';

interface SpecialIssuePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: SpecialIssuePageProps): Promise<Metadata> {
  const { slug } = await params;
  const special = await getSpecialIssue(slug);
  if (!special) return { title: 'Special Issue Not Found' };
  return {
    title: special.title,
    description: special.description?.slice(0, 160) || `Special issue of ${special.journal.name}.`,
    alternates: { canonical: `${SITE_URL}/special-issues/${special.slug}` },
  };
}

export default async function SpecialIssueDetailPage({ params }: SpecialIssuePageProps) {
  const { slug } = await params;
  const special = await getSpecialIssue(slug);
  if (!special) notFound();

  const isOpen =
    special.status === 'PUBLISHED' &&
    (!special.submissionDeadline || new Date(special.submissionDeadline).getTime() >= Date.now());
  const target = isOpen ? resolveSubmissionTarget(special.submissionUrl, special.title) : null;
  const sections = [
    { heading: 'Aims and Scope', body: special.aimsAndScope },
    { heading: 'Guest Editors', body: special.guestEditors },
    { heading: 'Submission Instructions', body: special.submissionInstructions },
  ].filter((section) => Boolean(section.body));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <Breadcrumbs
        items={[
          { label: 'Home', href: '/' },
          { label: 'Initiatives', href: '/initiatives' },
          { label: special.title, href: `/special-issues/${special.slug}` },
        ]}
      />
      {special.bannerUrl && (
        <img
          src={special.bannerUrl}
          alt=""
          className="mt-5 w-full rounded border border-border-hairline object-cover"
        />
      )}
      <header className="mt-6 space-y-3 border-b border-border-hairline pb-6">
        <Link
          href={`/journals/${special.journal.slug}`}
          className="inline-block rounded border border-border-hairline bg-surface px-2.5 py-0.5 font-sans text-xs font-semibold text-navy-900 hover:underline"
        >
          {special.journal.acronym} &middot; {special.journal.name}
        </Link>
        <h1 className="font-serif text-3xl font-semibold leading-tight text-navy-950">{special.title}</h1>
        {special.submissionDeadline && (
          <p className="inline-flex items-center gap-1.5 font-sans text-sm text-ink-muted">
            <Calendar className="h-4 w-4" aria-hidden="true" />
            Submission deadline: {formatDate(special.submissionDeadline)}
            {!isOpen && ' (closed)'}
          </p>
        )}
        {special.description && (
          <p className="whitespace-pre-line font-body text-base leading-relaxed text-ink">{special.description}</p>
        )}
      </header>

      <div className="mt-6 space-y-6">
        {sections.map((section) => (
          <section key={section.heading}>
            <h2 className="font-serif text-xl font-semibold text-navy-950">{section.heading}</h2>
            <p className="mt-2 whitespace-pre-line font-body text-sm leading-relaxed text-ink">{section.body}</p>
          </section>
        ))}
        {special.keywords.length > 0 && (
          <p className="font-sans text-xs text-ink-muted">
            <strong className="text-ink">Keywords:</strong> {special.keywords.join(', ')}
          </p>
        )}
        {target && (
          <SubmissionLink
            target={target}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white hover:bg-navy-800"
          >
            <span>Submit Manuscript</span>
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </SubmissionLink>
        )}
      </div>
    </div>
  );
}
