import { getJournalSettings, getPreviewByToken } from '@/lib/api';
import { ArticleDetailView } from '@/components/ArticleDetailView';
import { PreviewNotice } from '@/components/PreviewNotice';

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
  if (!token) return <PreviewNotice kind="article" hasToken={false} />;

  const [settings, data] = await Promise.all([getJournalSettings(), getPreviewByToken(token)]);
  if (data?.kind !== 'article') return <PreviewNotice kind="article" hasToken />;

  return <ArticleDetailView article={data.article} settings={settings} isPreview previewStatus={data.status} />;
}
