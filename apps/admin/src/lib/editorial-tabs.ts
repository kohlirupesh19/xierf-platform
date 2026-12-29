/**
 * Which tabs of the editorial dashboard a person may use, and on which journal. The API checks every request
 * itself; these rules mirror it so that nobody is offered a tab that would only answer "no access".
 * apps/api/src/integration/editorial-tabs.test.ts asks the API the same question.
 */

export const EDITORIAL_TABS = [
  'my-work', 'tasks', 'manuscripts', 'pages', 'navigation', 'profile', 'board', 'reviewers', 'feedback', 'analytics',
] as const;
export type EditorialTab = (typeof EDITORIAL_TABS)[number];

/** The parts of the signed-in user that decide about editorial access. */
export interface EditorialPerson {
  roles: readonly string[];
  journalRoles?: Record<string, readonly string[]>;
  /** Types of the person's open tasks, per journal. */
  taskScopes?: Record<string, readonly string[]>;
}

export interface EditorialAccess {
  tabs: EditorialTab[];
  /** Governs the journal: appoints people, assigns papers and manages every task. */
  isChief: boolean;
  /** May answer a change request of the publisher. */
  canSubmitChanges: boolean;
}

const GLOBAL_ROLES = ['SUPER_ADMIN', 'PUBLISHER_ADMIN'];
const CHIEF = ['CHIEF_EDITOR'];
const SENIOR = ['CHIEF_EDITOR', 'JOURNAL_ADMIN', 'MANAGING_EDITOR'];
const EDITORS = [...SENIOR, 'EDITOR'];
const STAFF = [...EDITORS, 'EDITORIAL_BOARD'];
const SETUP_TASKS = ['CONTENT_PAGE', 'JOURNAL_POLICY', 'JOURNAL_MENU'];

const TAB_RULES: Record<EditorialTab, { roles: readonly string[]; tasks?: readonly string[] }> = {
  'my-work': { roles: STAFF },
  // The API shows the tasks and members of others to the Chief Editor only, so nobody else could assign one.
  tasks: { roles: CHIEF },
  manuscripts: { roles: CHIEF },
  pages: { roles: SENIOR, tasks: SETUP_TASKS },
  navigation: { roles: SENIOR, tasks: SETUP_TASKS },
  profile: { roles: CHIEF, tasks: ['JOURNAL_INFO'] },
  board: { roles: CHIEF },
  // Other editors look for a reviewer from the paper they handle.
  reviewers: { roles: CHIEF },
  feedback: { roles: STAFF },
  analytics: { roles: CHIEF },
};

const isGlobal = (person: EditorialPerson): boolean => GLOBAL_ROLES.some((role) => person.roles.includes(role));

/** What a person may do on one journal. Without an editorial role there, open tasks count for nothing. */
export function getEditorialAccess(person: EditorialPerson, journalId: string): EditorialAccess {
  if (isGlobal(person)) return { tabs: [...EDITORIAL_TABS], isChief: true, canSubmitChanges: true };
  const roles = person.journalRoles?.[journalId] ?? [];
  const tasks = person.taskScopes?.[journalId] ?? [];
  const has = (allowed: readonly string[]) => roles.some((role) => allowed.includes(role));
  const tabs = has(STAFF)
    ? EDITORIAL_TABS.filter((tab) => {
        const rule = TAB_RULES[tab];
        return has(rule.roles) || tasks.some((task) => rule.tasks?.includes(task));
      })
    : [];
  return { tabs, isChief: has(CHIEF), canSubmitChanges: has(EDITORS) };
}

/** Tabs that work on at least one of the person's journals, for the menu. */
export function getEditorialTabs(person: EditorialPerson): EditorialTab[] {
  if (isGlobal(person)) return [...EDITORIAL_TABS];
  const open = new Set(Object.keys(person.journalRoles ?? {}).flatMap((id) => getEditorialAccess(person, id).tabs));
  return EDITORIAL_TABS.filter((tab) => open.has(tab));
}

/** The tab to show for the one in the address: that tab if it may be used, otherwise the start tab. */
export function resolveEditorialTab(requested: string | null, access: EditorialAccess): EditorialTab {
  return access.tabs.find((tab) => tab === requested) ?? getStartTab(access);
}

/** Chief Editors start on the papers of the journal, everybody else on their own work. */
export function getStartTab(access: EditorialAccess): EditorialTab {
  return access.isChief ? 'manuscripts' : 'my-work';
}

interface JournalChoice {
  person: EditorialPerson;
  journalIds: readonly string[];
  /** Journal named in the address. */
  requestedId: string | null;
  /** Journal that was open until now. */
  currentId: string | null;
  tab: string | null;
}

/**
 * The journal to show. A menu item does not name one, so it opens on the first journal where its tab works:
 * somebody can be Chief Editor of one journal and Board member of another. The bare address is the home of a Chief
 * Editor and prefers a journal they lead.
 */
export function pickJournal({ person, journalIds, requestedId, currentId, tab }: JournalChoice): string {
  if (requestedId && journalIds.includes(requestedId)) return requestedId;
  const current = currentId && journalIds.includes(currentId) ? currentId : null;
  const ordered = current ? [current, ...journalIds] : journalIds;
  const works = (id: string) => {
    const access = getEditorialAccess(person, id);
    return tab ? access.tabs.some((open) => open === tab) : access.isChief;
  };
  return ordered.find(works) ?? ordered[0] ?? '';
}

/** Address of a tab. */
export function editorialPath(tab: EditorialTab, journalId?: string): string {
  return `/editorial?${new URLSearchParams({ tab, ...(journalId ? { journalId } : {}) })}`;
}

/** Makes a link into the editorial dashboard, saved with a task, open on the journal of that task. */
export function withJournal(path: string | null, journalId: string): string | null {
  if (!path) return path;
  const [pathname, query = ''] = path.split('?');
  if (pathname !== '/editorial') return path;
  const params = new URLSearchParams(query);
  params.set('journalId', journalId);
  return `${pathname}?${params}`;
}
