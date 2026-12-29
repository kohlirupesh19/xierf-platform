'use client';

import { JournalNavigationBuilder } from '@/components/JournalNavigationBuilder';
import { JournalPagesManager } from '@/components/JournalPagesManager';
import type { JournalSetup } from '../useJournalWorkspace';

interface SetupTabProps {
  journalId: string;
  setup: JournalSetup | null;
  error: string | null;
  onReload: () => Promise<void>;
}

function SetupPlaceholder({ error }: { error: string | null }) {
  return (
    <p className="rounded border border-border-hairline bg-white p-8 text-center text-xs text-ink-muted">
      {error ?? 'Loading journal setup…'}
    </p>
  );
}

/** Public pages of the journal. */
export function PagesTab({ journalId, setup, error, onReload, onOpenNavigation }: SetupTabProps & { onOpenNavigation: () => void }) {
  return (
    <div className="space-y-3">
      <div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
        Setup your assigned journal&apos;s public pages, policies, and custom content here. Super Administrators preview these pages in read-only supervisory mode and can request changes in the <strong>Change Requests</strong> tab.
      </div>
      {setup ? (
        <JournalPagesManager
          key={journalId}
          journalId={journalId}
          journalSlug={setup.slug}
          journalAcronym={setup.acronym}
          journalIsPublic={setup.isPublic}
          pages={setup.pages}
          headings={setup.headings}
          navMenuMap={setup.navMenuMap}
          onOpenNavigationTab={onOpenNavigation}
          onReload={onReload}
        />
      ) : (
        <SetupPlaceholder error={error} />
      )}
    </div>
  );
}

/** Menu of the journal website. */
export function NavigationTab({ journalId, setup, error, onReload }: SetupTabProps) {
  return (
    <div className="space-y-3">
      <div className="rounded-md border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900">
        Organize your journal&apos;s main navigation headings and assign your published custom/policy pages under dropdowns.
      </div>
      {setup ? (
        <JournalNavigationBuilder
          key={journalId}
          journalId={journalId}
          journalSlug={setup.slug}
          journalAcronym={setup.acronym}
          pages={setup.pages}
          onChanged={onReload}
        />
      ) : (
        <SetupPlaceholder error={error} />
      )}
    </div>
  );
}
