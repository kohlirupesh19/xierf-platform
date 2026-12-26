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

test('computeAuthorizedWorkspaces isolates REVIEWER and AUTHOR from admin consoles', () => {
  const revWs = computeAuthorizedWorkspaces(['REVIEWER']).map((w) => w.key);
  assert.deepEqual(revWs, ['reviewer']);
  assert.equal(getDefaultHomeForRoles(['REVIEWER']), '/reviewer');

  const authWs = computeAuthorizedWorkspaces(['AUTHOR']).map((w) => w.key);
  assert.deepEqual(authWs, ['author']);
  assert.equal(getDefaultHomeForRoles(['AUTHOR']), '/author');

  const multiWs = computeAuthorizedWorkspaces(['EDITOR', 'REVIEWER', 'AUTHOR']).map((w) => w.key);
  assert.equal(multiWs.includes('board'), true);
  assert.equal(multiWs.includes('reviewer'), true);
  assert.equal(multiWs.includes('author'), true);
  assert.equal(multiWs.includes('platform-admin'), false);
});
