import { getJournalSettings, getPreviewByToken } from '@/lib/api';
import { IssueDetailView } from '@/components/IssueDetailView';
import { PreviewNotice } from '@/components/PreviewNotice';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Draft Issue Preview',
  robots: { index: false, follow: false },
};

export default async function PreviewIssuePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  if (!token) return <PreviewNotice kind="issue" hasToken={false} />;

  const [settings, data] = await Promise.all([getJournalSettings(), getPreviewByToken(token)]);
  if (data?.kind !== 'issue') return <PreviewNotice kind="issue" hasToken />;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <IssueDetailView issue={data.issue} settings={settings} isPreview previewStatus={data.status} />
    </div>
  );
}
