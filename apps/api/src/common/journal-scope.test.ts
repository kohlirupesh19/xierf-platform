import assert from 'node:assert/strict';
import test from 'node:test';
import {
  JOURNAL_SCOPES,
  accessibleJournalIds,
  assertJournalScope,
  assertJournalUnchanged,
  assertSameJournal,
  journalScopeWhere,
  resolveOwnedJournalId,
} from './journal-scope';
import type { RequestAdminContext } from './decorators';

const JOURNAL_A = '11111111-1111-4111-8111-111111111111';
const JOURNAL_B = '22222222-2222-4222-8222-222222222222';

function actor(overrides: Partial<RequestAdminContext>): RequestAdminContext {
  return {
    id: 'user-1',
    email: 'user@example.org',
    roles: [],
    permissions: [],
    assignedJournalIds: Object.keys(overrides.journalRoles ?? {}),
    journalRoles: {},
    taskScopes: {},
    ...overrides,
  } as RequestAdminContext;
}

test('an editor role on one journal gives nothing on another', () => {
  const mixed = actor({
    roles: ['EDITOR', 'REVIEWER'],
    journalRoles: { [JOURNAL_A]: ['EDITOR'], [JOURNAL_B]: ['REVIEWER'] },
  });
  assert.doesNotThrow(() => assertJournalScope(mixed, JOURNAL_A, JOURNAL_SCOPES.ARTICLES));
  assert.throws(() => assertJournalScope(mixed, JOURNAL_B, JOURNAL_SCOPES.ARTICLES));
  assert.deepEqual(accessibleJournalIds(mixed, JOURNAL_SCOPES.ARTICLES), [JOURNAL_A]);
});

test('list filters never fall back to every journal', () => {
  const outsider = actor({ roles: ['REVIEWER'], journalRoles: { [JOURNAL_A]: ['REVIEWER'] } });
  assert.deepEqual(journalScopeWhere(outsider, JOURNAL_SCOPES.ARTICLES), { journalId: { in: [] } });
  assert.deepEqual(journalScopeWhere(actor({ roles: ['SUPER_ADMIN'] }), JOURNAL_SCOPES.ARTICLES), {});
  assert.throws(() => journalScopeWhere(outsider, JOURNAL_SCOPES.ARTICLES, JOURNAL_A));
});

test('journal lifecycle actions are reserved for publisher administrators', () => {
  const chief = actor({ roles: ['CHIEF_EDITOR'], journalRoles: { [JOURNAL_A]: ['CHIEF_EDITOR'] } });
  assert.throws(() => assertJournalScope(chief, JOURNAL_A, JOURNAL_SCOPES.JOURNAL_LIFECYCLE));
  assert.doesNotThrow(() =>
    assertJournalScope(actor({ roles: ['PUBLISHER_ADMIN'] }), JOURNAL_A, JOURNAL_SCOPES.JOURNAL_LIFECYCLE),
  );
});

test('an open task opens only the surface and journal it was given for', () => {
  const helper = actor({
    roles: ['EDITORIAL_BOARD'],
    journalRoles: { [JOURNAL_A]: ['EDITORIAL_BOARD'], [JOURNAL_B]: ['EDITORIAL_BOARD'] },
    taskScopes: { [JOURNAL_A]: ['ARTICLE_CHECK'] },
  });
  assert.doesNotThrow(() => assertJournalScope(helper, JOURNAL_A, JOURNAL_SCOPES.ARTICLES));
  assert.throws(() => assertJournalScope(helper, JOURNAL_A, JOURNAL_SCOPES.VOLUMES_ISSUES));
  assert.throws(() => assertJournalScope(helper, JOURNAL_B, JOURNAL_SCOPES.ARTICLES));
});

test('new records are only placed automatically when a single journal is possible', () => {
  const single = actor({ roles: ['EDITOR'], journalRoles: { [JOURNAL_A]: ['EDITOR'] } });
  const both = actor({ roles: ['EDITOR'], journalRoles: { [JOURNAL_A]: ['EDITOR'], [JOURNAL_B]: ['EDITOR'] } });
  assert.equal(resolveOwnedJournalId(single, JOURNAL_SCOPES.ARTICLES, null), JOURNAL_A);
  assert.throws(() => resolveOwnedJournalId(single, JOURNAL_SCOPES.ARTICLES, JOURNAL_B));
  assert.throws(() => resolveOwnedJournalId(both, JOURNAL_SCOPES.ARTICLES, undefined));
});

test('records cannot be moved or linked across journals', () => {
  assert.throws(() => assertSameJournal(JOURNAL_A, JOURNAL_B, 'volume'));
  assert.doesNotThrow(() => assertSameJournal(JOURNAL_A, JOURNAL_A, 'volume'));
  assert.throws(() => assertJournalUnchanged(JOURNAL_A, JOURNAL_B));
  assert.throws(() => assertJournalUnchanged(JOURNAL_A, null));
  assert.doesNotThrow(() => assertJournalUnchanged(JOURNAL_A, undefined));
  assert.doesNotThrow(() => assertJournalUnchanged(null, JOURNAL_A));
});
