'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/AuthContext';
import { DashboardShell } from '@/components/DashboardShell';
import { EditorialTasksPanel } from '@/components/EditorialTasksPanel';
import {
  editorialPath,
  getEditorialAccess,
  getStartTab,
  pickJournal,
  resolveEditorialTab,
  type EditorialPerson,
  type EditorialTab,
} from '@/lib/editorial-tabs';
import { AnalyticsTab } from './tabs/AnalyticsTab';
import { FeedbackTab } from './tabs/FeedbackTab';
import { ManuscriptsTab } from './tabs/ManuscriptsTab';
import { MyWorkTab } from './tabs/MyWorkTab';
import { ProfileTab } from './tabs/ProfileTab';
import { EMPTY_REVIEWER_INVITE, ReviewersTab } from './tabs/ReviewersTab';
import { NavigationTab, PagesTab } from './tabs/SetupTabs';
import { EMPTY_BOARD_INVITE, TeamTab } from './tabs/TeamTab';
import type { JournalOption } from './types';
import { useEditorialJournals, useJournalWorkspace } from './useJournalWorkspace';
import { useTabMessages } from './useTabMessages';

const NOBODY: EditorialPerson = { roles: [] };

/** The journal and tab to show. The address decides, within what the person may use. */
function useEditorialLocation(journals: JournalOption[] | null, person: EditorialPerson) {
  const router = useRouter();
  const params = useSearchParams();
  const [lastJournalId, setLastJournalId] = useState<string | null>(null);

  const mine = useMemo(
    () => (journals ?? []).filter((j) => getEditorialAccess(person, j.id).tabs.length > 0),
    [journals, person],
  );
  const requestedTab = params.get('tab');
  const requestedId = params.get('journalId');
  const journalId = pickJournal({
    person,
    journalIds: mine.map((j) => j.id),
    requestedId,
    currentId: lastJournalId,
    tab: requestedTab,
  });
  const access = useMemo(() => getEditorialAccess(person, journalId), [person, journalId]);
  const tab = resolveEditorialTab(requestedTab, access);

  useEffect(() => {
    if (journalId) setLastJournalId(journalId);
  }, [journalId]);

  // Keeps the address and the menu on the tab that is really shown. Chief Editors start on the bare address.
  const isShown = tab === requestedTab || (!requestedTab && access.isChief);
  useEffect(() => {
    if (journalId && !isShown) router.replace(editorialPath(tab, requestedId ? journalId : undefined), { scroll: false });
  }, [journalId, isShown, tab, requestedId, router]);

  return {
    journals: mine,
    journalId,
    access,
    tab,
    search: params.toString(),
    openTab: (next: EditorialTab) => router.replace(editorialPath(next, journalId), { scroll: false }),
    openJournal: (nextId: string) => {
      const next = getEditorialAccess(person, nextId);
      router.replace(editorialPath(next.tabs.includes(tab) ? tab : getStartTab(next), nextId), { scroll: false });
    },
  };
}

function Figure({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded border border-border-hairline bg-white p-4">
      <div className="text-[11px] font-semibold uppercase text-ink-muted">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function EditorialWorkspace() {
  const { user } = useAuth();
  const { journals: allJournals, error: journalsError } = useEditorialJournals(user);
  const { journals, journalId, access, tab, search, openTab, openJournal } = useEditorialLocation(allJournals, user ?? NOBODY);
  const workspace = useJournalWorkspace(journalId, access.tabs);
  const messages = useTabMessages();
  const { overview, manuscripts, team, pool, profile, setup, feedbackItems, setPoolQuery } = workspace;
  const { clear } = messages;

  // Kept here so that a half-written invitation survives a look at another tab.
  const [boardInvite, setBoardInvite] = useState(EMPTY_BOARD_INVITE);
  const [reviewerInvite, setReviewerInvite] = useState(EMPTY_REVIEWER_INVITE);
  const [taskTargetId, setTaskTargetId] = useState('');
  const [boardWorkload, setBoardWorkload] = useState<Record<string, { open: number; done: number }>>({});

  // Searches, pickers and messages refer to people and tasks of one journal, so they must not survive a switch.
  useEffect(() => {
    setPoolQuery('');
    setTaskTargetId('');
    setBoardWorkload({});
    clear();
  }, [journalId, setPoolQuery, clear]);

  const members = team.filter((m) => m.roleName !== 'REVIEWER');
  const labels: Record<EditorialTab, string> = {
    'my-work': 'My Work',
    tasks: 'Tasks',
    manuscripts: `Papers (${manuscripts.length})`,
    pages: `Pages (${setup?.pages.length ?? 0})`,
    navigation: 'Menu',
    profile: 'Journal Info',
    board: `Team (${members.length})`,
    reviewers: `Reviewers (${pool.length})`,
    feedback: `Change Requests (${feedbackItems.length})`,
    analytics: 'Stats',
  };
  const error = messages.error ?? journalsError ?? workspace.error;
  const setupProps = { journalId, setup, error: workspace.setupError, onReload: workspace.reloadSetup };

  return (
    <DashboardShell
      title="Editorial"
      breadcrumb="Journal Workspace"
      search={search}
      actions={
        journals.length > 0 ? (
          <select
            aria-label="Journal"
            value={journalId}
            onChange={(e) => openJournal(e.target.value)}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900"
          >
            {journals.map((j) => (
              <option key={j.id} value={j.id}>{j.acronym} — {j.name}</option>
            ))}
          </select>
        ) : undefined
      }
    >
      {error && <div role="alert" className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {messages.notice && <div role="status" className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{messages.notice}</div>}

      {!journalId && !journalsError && (
        <p className="rounded border border-border-hairline bg-white p-8 text-center text-xs text-ink-muted">
          {allJournals ? 'You are not assigned to a journal yet. Please ask the publisher.' : 'Loading your journals…'}
        </p>
      )}

      {journalId && (
        <>
          {access.isChief && (
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Figure label="Total Submissions" value={overview?.totalManuscripts ?? 0} tone="text-navy-900" />
              <Figure label="Under Review" value={overview?.underReview ?? 0} tone="text-navy-900" />
              <Figure label="Pending Decisions" value={overview?.decisionPending ?? 0} tone="text-gold-600" />
            </div>
          )}

          <div className="mb-5 flex flex-nowrap gap-2 overflow-x-auto border-b border-border-hairline pb-3 sm:flex-wrap">
            {access.tabs.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tab === key}
                onClick={() => openTab(key)}
                className={`shrink-0 rounded px-3.5 py-2 text-xs font-semibold ${tab === key ? 'bg-navy-900 text-white' : 'border border-border-hairline bg-white text-navy-900'}`}
              >
                {labels[key]}
              </button>
            ))}
          </div>

          {tab === 'my-work' && <MyWorkTab />}
          {tab === 'tasks' && (
            <EditorialTasksPanel
              key={journalId}
              journalId={journalId}
              scope="board"
              preselectedUserId={taskTargetId}
              onTasksChanged={(workload) =>
                setBoardWorkload(
                  Object.fromEntries(workload.map((m) => [m.userId, { open: m.todo + m.inProgress, done: m.done }])),
                )
              }
            />
          )}
          {tab === 'manuscripts' && (
            <ManuscriptsTab manuscripts={manuscripts} team={team} messages={messages} onChanged={workspace.reload} />
          )}
          {tab === 'pages' && <PagesTab {...setupProps} onOpenNavigation={() => openTab('navigation')} />}
          {tab === 'navigation' && <NavigationTab {...setupProps} />}
          {tab === 'profile' && profile && (
            <ProfileTab journalId={journalId} profile={profile} onProfileChange={workspace.setProfile} messages={messages} />
          )}
          {tab === 'board' && (
            <TeamTab
              journalId={journalId}
              members={members}
              workload={boardWorkload}
              draft={boardInvite}
              onDraftChange={setBoardInvite}
              onAssignTask={(userId) => {
                setTaskTargetId(userId);
                openTab('tasks');
              }}
              messages={messages}
              onChanged={workspace.reload}
            />
          )}
          {tab === 'reviewers' && (
            <ReviewersTab
              key={journalId}
              journalId={journalId}
              pool={pool}
              poolError={workspace.poolError}
              query={workspace.poolQuery}
              onQueryChange={setPoolQuery}
              draft={reviewerInvite}
              onDraftChange={setReviewerInvite}
              messages={messages}
              onChanged={workspace.reload}
            />
          )}
          {tab === 'feedback' && <FeedbackTab items={feedbackItems} canSubmitChanges={access.canSubmitChanges} />}
          {tab === 'analytics' && <AnalyticsTab analytics={workspace.analytics} />}
        </>
      )}
    </DashboardShell>
  );
}

export default function EditorialPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-ink-muted">Loading your workspace…</div>}>
      <EditorialWorkspace />
    </Suspense>
  );
}
