import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  EDITORIAL_TABS,
  getEditorialAccess,
  getEditorialTabs,
  pickJournal,
  resolveEditorialTab,
  withJournal,
  type EditorialPerson,
  type EditorialTab,
} from './editorial-tabs';

const A = 'journal-a';
const B = 'journal-b';
const person = (journalRoles: Record<string, string[]>, taskScopes: Record<string, string[]> = {}): EditorialPerson => ({
  roles: [...new Set(Object.values(journalRoles).flat())],
  journalRoles,
  taskScopes,
});
const tabsFor = (role: string, tasks: string[] = []) => getEditorialAccess(person({ [A]: [role] }, { [A]: tasks }), A).tabs;

describe('editorial tabs', () => {
  // Keep in step with apps/api/src/integration/editorial-tabs.test.ts, which asks the API the same question.
  const EXPECTED: Record<string, EditorialTab[]> = {
    CHIEF_EDITOR: [...EDITORIAL_TABS],
    MANAGING_EDITOR: ['my-work', 'pages', 'navigation', 'feedback'],
    EDITOR: ['my-work', 'feedback'],
    EDITORIAL_BOARD: ['my-work', 'feedback'],
    REVIEWER: [],
  };

  it('are exactly the ones each role may use', () => {
    for (const [role, tabs] of Object.entries(EXPECTED)) assert.deepEqual([...tabsFor(role)].sort(), [...tabs].sort(), role);
    assert.deepEqual(getEditorialAccess({ roles: ['SUPER_ADMIN'] }, A).tabs, [...EDITORIAL_TABS]);
  });

  it('open for a Board member while a task needs them', () => {
    for (const task of ['CONTENT_PAGE', 'JOURNAL_POLICY', 'JOURNAL_MENU']) {
      assert.deepEqual([...tabsFor('EDITORIAL_BOARD', [task])].sort(), ['feedback', 'my-work', 'navigation', 'pages'], task);
    }
    assert.deepEqual([...tabsFor('EDITORIAL_BOARD', ['JOURNAL_INFO'])].sort(), ['feedback', 'my-work', 'profile']);
    assert.deepEqual(tabsFor('EDITORIAL_BOARD', ['OTHER']), tabsFor('EDITORIAL_BOARD'));
    assert.deepEqual(tabsFor('REVIEWER', ['CONTENT_PAGE']), [], 'a reviewer never enters the editorial dashboard');
  });

  it('only offer the actions the API accepts', () => {
    const access = (role: string) => getEditorialAccess(person({ [A]: [role] }), A);
    assert.equal(access('CHIEF_EDITOR').isChief, true);
    assert.equal(access('MANAGING_EDITOR').isChief, false);
    assert.equal(access('EDITOR').canSubmitChanges, true);
    assert.equal(access('EDITORIAL_BOARD').canSubmitChanges, false);
  });

  it('belong to one journal, not to the person', () => {
    const mixed = person({ [A]: ['CHIEF_EDITOR'], [B]: ['EDITORIAL_BOARD'] });
    assert.equal(getEditorialAccess(mixed, A).tabs.includes('board'), true);
    assert.equal(getEditorialAccess(mixed, B).tabs.includes('board'), false);
    assert.deepEqual(getEditorialAccess(mixed, 'unknown').tabs, []);
    assert.equal(getEditorialTabs(mixed).includes('board'), true, 'the menu covers all journals');
    assert.deepEqual(getEditorialTabs({ roles: ['CHIEF_EDITOR'] }), []);
  });
});

describe('opening a tab by address', () => {
  const board = getEditorialAccess(person({ [A]: ['EDITORIAL_BOARD'] }), A);
  const chief = getEditorialAccess(person({ [A]: ['CHIEF_EDITOR'] }), A);

  it('starts Chief Editors on the papers and everybody else on their own work', () => {
    for (const requested of [null, '', 'nonsense', 'constructor']) {
      assert.equal(resolveEditorialTab(requested, chief), 'manuscripts');
      assert.equal(resolveEditorialTab(requested, board), 'my-work');
    }
  });

  it('sends people back from tabs they may not use', () => {
    for (const tab of ['board', 'analytics', 'pages', 'profile', 'manuscripts']) assert.equal(resolveEditorialTab(tab, board), 'my-work', tab);
    assert.equal(resolveEditorialTab('board', chief), 'board');
    assert.equal(resolveEditorialTab('feedback', board), 'feedback');
  });
});

describe('choosing the journal', () => {
  const mixed = person({ [A]: ['EDITORIAL_BOARD'], [B]: ['CHIEF_EDITOR'] });
  const pick = (input: Partial<Parameters<typeof pickJournal>[0]>) =>
    pickJournal({ person: mixed, journalIds: [A, B], requestedId: null, currentId: null, tab: null, ...input });

  it('follows the address, then the current journal, then the first one', () => {
    assert.equal(pick({ tab: 'my-work' }), A);
    assert.equal(pick({ tab: 'my-work', currentId: B }), B);
    assert.equal(pick({ tab: 'my-work', currentId: B, requestedId: A }), A);
    assert.equal(pick({ tab: 'my-work', requestedId: 'not-mine' }), A);
    assert.equal(pick({ journalIds: [] }), '');
  });

  it('opens the home of a Chief Editor on a journal they lead', () => {
    assert.equal(pick({}), B);
    assert.equal(pick({ currentId: A }), B);
    assert.equal(pick({ requestedId: A }), A);
    const board = person({ [A]: ['EDITORIAL_BOARD'], [B]: ['EDITOR'] });
    assert.equal(pick({ person: board }), A);
    assert.equal(pick({ person: board, currentId: B }), B);
  });

  it('moves to a journal where a menu item works', () => {
    assert.equal(pick({ currentId: A, tab: 'board' }), B);
    assert.equal(pick({ currentId: A, tab: 'feedback' }), A);
    assert.equal(pick({ currentId: A, tab: 'nonsense' }), A);
    assert.equal(pick({ requestedId: A, tab: 'board' }), A, 'a journal chosen on purpose stays');
  });
});

describe('work area of a task', () => {
  it('opens in the journal the task belongs to', () => {
    assert.equal(withJournal('/editorial?tab=pages', B), `/editorial?tab=pages&journalId=${B}`);
    assert.equal(withJournal('/editorial', B), `/editorial?journalId=${B}`);
    assert.equal(withJournal('/editorial?journalId=x&tab=pages', B), `/editorial?journalId=${B}&tab=pages`);
    for (const path of ['/volumes', '/editorial/reviews/1', '/editorial-board', null]) assert.equal(withJournal(path, B), path);
  });
});
