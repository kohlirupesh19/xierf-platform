import assert from 'node:assert/strict';
import test from 'node:test';
import {
  anonymizeManuscriptForReviewer,
  canTransitionManuscript,
} from './workflow';
import { computeAuthorizedWorkspaces, getDefaultHomeForRoles } from '../auth/portal.service';

test('workflow enforces valid transitions and blocks illegal jumps', () => {
  assert.equal(canTransitionManuscript('DRAFT', 'SUBMITTED', ['AUTHOR']).allowed, true);
  assert.equal(canTransitionManuscript('DRAFT', 'ACCEPTED', ['SUPER_ADMIN']).allowed, false);
  assert.equal(canTransitionManuscript('SUBMITTED', 'REJECTED', ['AUTHOR']).allowed, false);
  assert.equal(canTransitionManuscript('DECISION_PENDING', 'ACCEPTED', ['CHIEF_EDITOR']).allowed, true);
  assert.equal(canTransitionManuscript('DECISION_PENDING', 'ACCEPTED', ['EDITOR']).allowed, false);
  assert.equal(canTransitionManuscript('DECISION_PENDING', 'ACCEPTED', ['REVIEWER']).allowed, false);
  assert.equal(canTransitionManuscript('REVISION_REQUESTED', 'REVISED_SUBMITTED', ['AUTHOR']).allowed, true);
  assert.equal(canTransitionManuscript('REVISION_REQUESTED', 'REVISED_SUBMITTED', ['REVIEWER']).allowed, false);
});

test('anonymizeManuscriptForReviewer strips author PII under DOUBLE_ANONYMOUS', () => {
  const m = {
    reviewModel: 'DOUBLE_ANONYMOUS',
    title: 'Agents Paper',
    author: { fullName: 'Dr. Secret Author', email: 'secret@uni.edu' },
    coAuthors: [{ fullName: 'Co Author' }],
    coverLetter: 'Dear Chief Editor, from MIT...',
    conflictDeclaration: 'Grant #12345',
  };
  const blinded = anonymizeManuscriptForReviewer(m);
  assert.equal(blinded.author, undefined);
  assert.deepEqual(blinded.coAuthors, []);
  assert.equal(blinded.coverLetter, null);
  assert.equal(blinded.conflictDeclaration, null);

  const open = anonymizeManuscriptForReviewer({ ...m, reviewModel: 'OPEN' });
  assert.ok(open.author);
});

test('every role has a home that exists, the same one as in the dashboard', () => {
  // Keep in step with HOMES in apps/admin/src/lib/role-routing.test.ts.
  const homes: Record<string, string> = {
    SUPER_ADMIN: '/platform-admin',
    CHIEF_EDITOR: '/editorial',
    MANAGING_EDITOR: '/editorial',
    EDITOR: '/editorial',
    EDITORIAL_BOARD: '/editorial',
    PUBLISHER_ADMIN: '/account',
    JOURNAL_ADMIN: '/account',
    CONTENT_ADMIN: '/account',
    CONTENT_EDITOR: '/account',
    READ_ONLY_AUDITOR: '/account',
    REVIEWER: '/reviewer',
    AUTHOR: '/author',
  };
  for (const [role, home] of Object.entries(homes)) assert.equal(getDefaultHomeForRoles([role]), home, role);
  assert.equal(getDefaultHomeForRoles(['JOURNAL_ADMIN', 'REVIEWER']), '/reviewer');
});

test('only Super Admins can switch to the main website workspace', () => {
  const website = (role: string) => computeAuthorizedWorkspaces([role]).find((workspace) => workspace.key === 'cms');
  assert.equal(website('SUPER_ADMIN')?.href, '/platform-admin/website');
  for (const role of ['PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CONTENT_ADMIN', 'CHIEF_EDITOR', 'AUTHOR']) {
    assert.equal(website(role), undefined, role);
  }
});

test('computeAuthorizedWorkspaces isolates REVIEWER and AUTHOR from admin consoles', () => {
  const revWs = computeAuthorizedWorkspaces(['REVIEWER']).map((w) => w.key);
  assert.deepEqual(revWs, ['reviewer']);
  assert.equal(getDefaultHomeForRoles(['REVIEWER']), '/reviewer');

  const authWs = computeAuthorizedWorkspaces(['AUTHOR']).map((w) => w.key);
  assert.deepEqual(authWs, ['author']);
  assert.equal(getDefaultHomeForRoles(['AUTHOR']), '/author');

  const multiWs = computeAuthorizedWorkspaces(['EDITOR', 'REVIEWER', 'AUTHOR']).map((w) => w.key);
  assert.deepEqual(multiWs, ['editorial', 'reviewer', 'author'], 'one editorial workspace for every editorial role');
  assert.equal(multiWs.includes('reviewer'), true);
  assert.equal(multiWs.includes('author'), true);
  assert.equal(multiWs.includes('platform-admin'), false);
});
