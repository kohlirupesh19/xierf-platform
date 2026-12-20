import Link from 'next/link';
import { getJournalSettings, getPreviewByToken } from '@/lib/api';
import { ArticleDetailView } from '@/components/ArticleDetailView';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Draft Article Preview',
  robots: { index: false, follow: false },
};

export default async function PreviewArticlePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-serif text-2xl font-semibold text-navy-950">Preview Token Required</h1>
        <p className="mt-2 font-body text-sm text-ink-muted">
          Open article previews directly from the IJFMA Management Dashboard.
        </p>
        <Link href="/" className="mt-6 inline-block rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white">
          Return Home
        </Link>
      </div>
    );
  }

  const [settings, data] = await Promise.all([
    getJournalSettings(),
    getPreviewByToken(token),
  ]);

  if (!data || data.kind !== 'article') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <h1 className="font-serif text-2xl font-semibold text-navy-950">
          Preview Link Invalid or Expired
        </h1>
        <p className="mt-2 font-body text-sm text-ink-muted">
          Draft preview tokens expire after 15 minutes. Generate a fresh preview link from the Article Editor in the dashboard.
        </p>
      </div>
    );
  }

  return (
    <ArticleDetailView
      article={data.article}
      settings={settings}
      isPreview
      previewStatus={data.status}
    />
  );
}
