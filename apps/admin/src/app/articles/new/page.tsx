'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { ArticleEditor } from '@/components/ArticleEditor';

function NewArticleContent() {
  const sp = useSearchParams();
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
