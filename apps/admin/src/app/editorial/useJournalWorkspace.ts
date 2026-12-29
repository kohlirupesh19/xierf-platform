import { useEffect, useState } from 'react';
import type { JournalPageRecord } from '@/components/JournalPagesManager';
import { apiRequest, ApiError, isAbortError } from '@/lib/api';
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

interface JournalSetup {
  slug: string;
  acronym: string;
  isPublic: boolean;
  pages: JournalPageRecord[];
  headings: Array<{ id: string; label: string }>;
  /** Page slug to the label of the menu that shows it. */
  navMenuMap: Record<string, string>;
}

async function fetchJournals(signal: AbortSignal): Promise<JournalOption[]> {
  const workspaces = await apiRequest<{ journalAssignments: Array<{ journalId: string; journal: JournalOption }> }>(
    '/auth/workspaces',
    { signal },
  );
  if (workspaces.journalAssignments.length > 0) return workspaces.journalAssignments.map((a) => a.journal);
  // Super Admins hold no journal assignment but may oversee every journal.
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

/** Everything the Chief Editor workspace shows for the selected journal, each part loaded on its own. */
export function useJournalWorkspace() {
  const [journals, setJournals] = useState<JournalOption[]>([]);
  const [selectedJournalId, setSelectedJournalId] = useState('');
  const [journalsError, setJournalsError] = useState<string | null>(null);
  const [poolQuery, setPoolQuery] = useState('');
  const debouncedPoolQuery = useDebouncedValue(poolQuery.trim());

  useEffect(() => {
    const controller = new AbortController();
    fetchJournals(controller.signal)
      .then((list) => {
        setJournals(list);
        setSelectedJournalId((current) => current || (list[0]?.id ?? ''));
      })
      .catch((err: unknown) => {
        if (isAbortError(err)) return;
        setJournalsError(err instanceof ApiError ? err.message : 'Unable to load assigned journals.');
      });
    return () => controller.abort();
  }, []);

  const key = selectedJournalId || null;
  const core = useKeyedResource(key, fetchCore);
  // Kept apart from the rest so that refreshing papers or searching reviewers never discards unsaved profile edits.
  const profile = useKeyedResource(key, fetchProfile);
  const setup = useKeyedResource(key, fetchSetup);
  const analytics = useKeyedResource(key, fetchAnalytics);
  const feedback = useKeyedResource(key, fetchFeedback);
  const pool = useKeyedResource(
    key,
    async (journalId, signal) => {
      const qs = new URLSearchParams({ journalId, ...(debouncedPoolQuery ? { q: debouncedPoolQuery } : {}) });
      return (await apiRequest<{ data: ReviewerPoolItem[] }>(`/editorial/reviewers/pool?${qs}`, { signal })).data;
    },
    debouncedPoolQuery,
  );

  return {
    journals,
    selectedJournalId,
    setSelectedJournalId,
    overview: core.data?.overview ?? null,
    manuscripts: core.data?.manuscripts ?? [],
    team: core.data?.team ?? [],
    profile: profile.data,
    setProfile: profile.setData,
    setup: setup.data,
    setupError: setup.error,
    reloadSetup: setup.reload,
    journalAnalytics: analytics.data,
    feedbackItems: feedback.data ?? [],
    pool: pool.data ?? [],
    poolQuery,
    setPoolQuery,
    error: journalsError ?? core.error ?? pool.error,
    reload: core.reload,
  };
}
