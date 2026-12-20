'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Layers } from 'lucide-react';
import { DashboardShell } from '@/components/DashboardShell';
import { useJournal } from '@/components/JournalContext';

export default function JournalSettingsRedirectPage() {
  const { selectedJournal, selectedJournalId } = useJournal();
  const router = useRouter();

  useEffect(() => {
    if (selectedJournalId) {
      router.replace(`/journals/${selectedJournalId}`);
    }
  }, [selectedJournalId, router]);

  return (
    <DashboardShell
      title="Journal Settings"
      breadcrumb="Consolidated into Journal Workspace"
    >
      <div className="rounded border border-border-hairline bg-white p-10 text-center">
        <Layers className="mx-auto h-9 w-9 text-gold-600" />
        <h2 className="mt-3 text-base font-bold text-navy-950">
          {selectedJournal
            ? `Redirecting to ${selectedJournal.acronym} workspace…`
            : 'All journal settings now live inside each journal workspace'}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-ink-muted">
          Select a journal from the top <strong>Journal:</strong> dropdown or open the Journals directory to edit its profile, APC, navigation headings, custom pages, and footer.
        </p>
        <div className="mt-5">
          <Link
            href={selectedJournalId ? `/journals/${selectedJournalId}` : '/journals'}
            className="inline-flex items-center gap-1.5 rounded bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <span>{selectedJournal ? `Open ${selectedJournal.acronym} Settings` : 'Open Journals Directory'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </DashboardShell>
  );
}
