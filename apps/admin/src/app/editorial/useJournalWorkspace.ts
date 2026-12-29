import { useEffect, useState } from 'react';
import type { AuthenticatedAdmin } from '@ijfma/shared-types';
import type { JournalPageRecord } from '@/components/JournalPagesManager';
import { apiRequest, ApiError, isAbortError } from '@/lib/api';
import type { EditorialTab } from '@/lib/editorial-tabs';
import { useDebouncedValue } from '@/lib/use-debounced-value';
import { useKeyedResource } from '@/lib/use-keyed-resource';
import type {
  FeedbackReviewItem,
  JournalAnalyticsPayload,
  JournalOption,
  ManuscriptRow,
  OperationalProfile,
  ReviewerPoolItem,
  TeamMember,
} from './types';

interface WorkspaceOverview {
  totalManuscripts: number;
  underReview: number;
  decisionPending: number;
}

interface NavigationRow {
  id: string;
  label: string;
  parentId: string | null;
  itemType: string;
  pageSlug: string | null;
}

export interface JournalSetup {
  slug: string;
  acronym: string;
  isPublic: boolean;
  pages: JournalPageRecord[];
  headings: Array<{ id: string; label: string }>;
  /** Page slug to the label of the menu that shows it. */
  navMenuMap: Record<string, string>;
}

async function fetchJournals(seesAll: boolean, signal: AbortSignal): Promise<JournalOption[]> {
  const workspaces = await apiRequest<{ journalAssignments: Array<{ journalId: string; journal: JournalOption }> }>(
    '/auth/workspaces',
    { signal },
  );
  if (workspaces.journalAssignments.length > 0) return workspaces.journalAssignments.map((a) => a.journal);
  // Super Admins hold no journal assignment but may oversee every journal. Others would be refused the full list.
  if (!seesAll) return [];
  return (await apiRequest<{ data: JournalOption[] }>('/admin/journals', { signal })).data;
}

async function fetchCore(journalId: string, signal: AbortSignal) {
  const qs = `?journalId=${encodeURIComponent(journalId)}`;
  const [overview, manuscripts, team] = await Promise.all([
    apiRequest<WorkspaceOverview>(`/editorial/overview${qs}`, { signal }),
    apiRequest<{ data: ManuscriptRow[] }>(`/editorial/manuscripts${qs}`, { signal }),
    apiRequest<{ data: TeamMember[] }>(`/editorial/journals/${journalId}/team`, { signal }),
  ]);
  return { overview, manuscripts: manuscripts.data, team: team.data };
}

async function fetchSetup(journalId: string, signal: AbortSignal): Promise<JournalSetup> {
  const [journal, pages, navigation] = await Promise.all([
    apiRequest<{ slug: string; acronym: string; isPublic: boolean }>(`/admin/journals/${journalId}`, { signal }),
    apiRequest<{ data: JournalPageRecord[] }>(`/admin/journals/${journalId}/pages`, { signal }),
    apiRequest<{ data: NavigationRow[] }>(`/admin/journals/${journalId}/navigation`, { signal }),
  ]);
  const headings = navigation.data.filter((row) => !row.parentId).map(({ id, label }) => ({ id, label }));
  const labels = new Map(headings.map((heading) => [heading.id, heading.label]));
  const navMenuMap = Object.fromEntries(
    navigation.data.flatMap((row) => {
      const label = row.parentId ? labels.get(row.parentId) : undefined;
      return row.itemType === 'PAGE' && row.pageSlug && label ? [[row.pageSlug, label]] : [];
    }),
  );
  return { slug: journal.slug, acronym: journal.acronym, isPublic: journal.isPublic, pages: pages.data, headings, navMenuMap };
}

const fetchProfile = (journalId: string, signal: AbortSignal) =>
  apiRequest<OperationalProfile>(`/editorial/journals/${journalId}/operational-profile`, { signal });
const fetchAnalytics = (journalId: string, signal: AbortSignal) =>
  apiRequest<JournalAnalyticsPayload>(`/journals/${journalId}/analytics`, { signal });
const fetchFeedback = async (journalId: string, signal: AbortSignal) =>
  (
    await apiRequest<{ data: FeedbackReviewItem[] }>(
      `/supervisory/feedback?journalId=${encodeURIComponent(journalId)}`,
      { signal },
    )
  ).data;

/** Journals the signed-in person edits. `null` while they load. */
export function useEditorialJournals(user: AuthenticatedAdmin | null): { journals: JournalOption[] | null; error: string | null } {
  const [journals, setJournals] = useState<JournalOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userId = user?.id;
  const seesAll = Boolean(user?.roles.includes('SUPER_ADMIN'));
  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    fetchJournals(seesAll, controller.signal)
      .then(setJournals)
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load assigned journals.');
      });
    return () => controller.abort();
  }, [userId, seesAll]);

  return { journals, error };
}

/**
 * What the tabs show for the selected journal, each part loaded on its own. Only parts behind one of `tabs` are
 * requested, because the API refuses the others.
 */
export function useJournalWorkspace(journalId: string, tabs: readonly EditorialTab[]) {
  const [poolQuery, setPoolQuery] = useState('');
  const debouncedPoolQuery = useDebouncedValue(poolQuery.trim());
  const keyFor = (tab: EditorialTab) => (journalId && tabs.includes(tab) ? journalId : null);

  const core = useKeyedResource(keyFor('manuscripts'), fetchCore);
  // Kept apart from the rest so that refreshing papers or searching reviewers never discards unsaved profile edits.
  const profile = useKeyedResource(keyFor('profile'), fetchProfile);
  const setup = useKeyedResource(keyFor('pages'), fetchSetup);
  const analytics = useKeyedResource(keyFor('analytics'), fetchAnalytics);
  const feedback = useKeyedResource(keyFor('feedback'), fetchFeedback);
  const pool = useKeyedResource(
    keyFor('reviewers'),
    async (id, signal) => {
      const qs = new URLSearchParams({ journalId: id, ...(debouncedPoolQuery ? { q: debouncedPoolQuery } : {}) });
      return (await apiRequest<{ data: ReviewerPoolItem[] }>(`/editorial/reviewers/pool?${qs}`, { signal })).data;
    },
    debouncedPoolQuery,
  );

  return {
    overview: core.data?.overview ?? null,
    manuscripts: core.data?.manuscripts ?? [],
    team: core.data?.team ?? [],
    profile: profile.data,
    setProfile: profile.setData,
    setup: setup.data,
    setupError: setup.error,
    reloadSetup: setup.reload,
    analytics: analytics.data,
    feedbackItems: feedback.data ?? [],
    pool: pool.data ?? [],
    poolError: pool.error,
    poolQuery,
    setPoolQuery,
    /** Failures of parts that have no place of their own to say so. */
    error: core.error ?? profile.error ?? analytics.error ?? feedback.error,
    reload: core.reload,
  };
}
