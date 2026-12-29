'use client';

import { useParams } from 'next/navigation';
import { DashboardShell } from '@/components/DashboardShell';
import { ArticleEditor } from '@/components/ArticleEditor';

export default function EditArticlePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <DashboardShell title="Edit Article" breadcrumb="Articles">
      <ArticleEditor key={id} articleId={id} />
    </DashboardShell>
  );
}
