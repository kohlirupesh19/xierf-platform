'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/components/AuthContext';
import { ArticleEditor } from '@/components/ArticleEditor';

function NewArticleContent() {
  const { user } = useAuth();
  const sp = useSearchParams();
  const isSuperOnly = Boolean(
    user?.roles.includes('SUPER_ADMIN') &&
      !user.roles.some((r) => ['CHIEF_EDITOR', 'EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'].includes(r)),
  );
  if (isSuperOnly) {
    return (
      <div className="rounded-lg border border-sky-200 bg-sky-50 p-6 text-sm text-sky-900 space-y-3">
        <p className="font-bold">Supervisory Mode — Routine Article Creation Disabled</p>
        <p>
          Routine article records are created and managed by each journal&apos;s Chief Editor and authorized Editors. Super Administrators supervise and approve article submissions in the Review Center.
        </p>
        <Link
          href="/platform-admin/publications"
          className="inline-block rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
        >
          Open Volumes &amp; Articles
        </Link>
      </div>
    );
  }
  return <ArticleEditor initialIssueId={sp.get('issueId')} />;
}

export default function NewArticlePage() {
  return (
    <DashboardShell title="Create New Article" breadcrumb="Articles">
      <Suspense fallback={<p className="text-sm text-ink-muted">Loading…</p>}>
        <NewArticleContent />
      </Suspense>
    </DashboardShell>
  );
}
