import assert from 'node:assert/strict';
import test from 'node:test';
import type { RequestAdminContext } from '../common/decorators';
import type { PrismaService } from '../prisma/prisma.module';
import { ManuscriptAccessService, isManuscriptAuthor, workflowRolesFor } from './manuscript-access.service';
import {
  canIssueDecision,
  canTransitionManuscript,
  resolveReviewModel,
  statusAfterReviewerInvited,
} from './workflow';

const JOURNAL = '11111111-1111-4111-8111-111111111111';
const OTHER_JOURNAL = '22222222-2222-4222-8222-222222222222';

function service(options: { orcid?: string; reviewing?: number; override?: object } = {}): ManuscriptAccessService {
  return new ManuscriptAccessService({
    userJournalAssignment: { findUnique: async () => ({ permissionsOverride: options.override ?? null }) },
    adminUser: { findUnique: async () => ({ orcid: options.orcid ?? null }) },
    reviewerAssignment: { count: async () => options.reviewing ?? 0 },
  } as unknown as PrismaService);
}

function actor(role: string, journalId = JOURNAL): RequestAdminContext {
  return {
    id: 'staff',
    email: 'staff@example.org',
    roles: [role],
    assignedJournalIds: [journalId],
    journalRoles: { [journalId]: [role] },
    taskScopes: {},
  } as unknown as RequestAdminContext;
}

const manuscript = {
  id: 'm1',
  journalId: JOURNAL,
  authorId: 'author',
  coAuthors: [{ fullName: 'Co', email: ' Staff@Example.org ' }],
  assignedEditorId: null,
  reviewModel: 'DOUBLE_ANONYMOUS',
};
const unrelated = { ...manuscript, coAuthors: [] };

test('co-authors are recognised by email or ORCID in any format', () => {
  assert.equal(isManuscriptAuthor({ email: 'staff@example.org' }, manuscript), true);
  assert.equal(
    isManuscriptAuthor(
      { orcid: 'https://orcid.org/0000-0002-1825-009x' },
      { authorId: 'a', coAuthors: [{ orcid: '0000-0002-1825-009X' }] },
    ),
    true,
  );
  assert.equal(isManuscriptAuthor({ email: '', orcid: null }, { authorId: 'a', coAuthors: [{ email: '' }] }), false);
  assert.equal(isManuscriptAuthor({ email: 'x@example.org' }, { authorId: 'a', coAuthors: 'corrupt' }), false);
});

test('authorship outranks every editorial role, even Super Admin', async () => {
  for (const role of ['CHIEF_EDITOR', 'EDITOR', 'SUPER_ADMIN']) {
    const access = await service().resolve(actor(role), manuscript);
    assert.equal(access.level, 'AUTHOR', role);
    assert.deepEqual(workflowRolesFor(access), [], role);
    await assert.rejects(service().resolveEditorial(actor(role), manuscript), /Conflict of interest/);
  }
});

test('a chief editor of another journal has no access', async () => {
  await assert.rejects(service().resolve(actor('CHIEF_EDITOR', OTHER_JOURNAL), unrelated));
  assert.equal((await service().resolve(actor('CHIEF_EDITOR'), unrelated)).level, 'CHIEF');
});

test('an editor reviewing a blinded paper cannot open the editorial view', async () => {
  await assert.rejects(service({ reviewing: 1 }).resolve(actor('EDITOR'), unrelated), /reviewer/);
  const open = await service({ reviewing: 1 }).resolve(actor('EDITOR'), { ...unrelated, reviewModel: 'OPEN' });
  assert.equal(open.level, 'EDITOR');
});

test('board members only see manuscripts assigned to them unless delegated', async () => {
  await assert.rejects(service().resolve(actor('EDITORIAL_BOARD'), unrelated));
  const assigned = await service().resolve(actor('EDITORIAL_BOARD'), { ...unrelated, assignedEditorId: 'staff' });
  assert.equal(assigned.level, 'BOARD');
  const delegated = await service({ override: { canViewAllManuscripts: true } }).resolve(
    actor('EDITORIAL_BOARD'),
    unrelated,
  );
  assert.equal(delegated.level, 'BOARD');
});

test('decisions follow the review stages', () => {
  assert.equal(canIssueDecision('SUBMITTED', 'ACCEPTED'), false);
  assert.equal(canIssueDecision('REVIEWS_RECEIVED', 'ACCEPTED'), true);
  assert.equal(canIssueDecision('SUBMITTED', 'REJECTED'), true);
  for (const closed of ['DRAFT', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'PRODUCTION'] as const) {
    assert.equal(canIssueDecision(closed, 'REJECTED'), false, closed);
  }
});

test('review status changes after an invitation are legal transitions', () => {
  for (const from of ['EDITOR_ASSIGNED', 'REVIEWER_SELECTION', 'REVIEWS_RECEIVED', 'REVISED_SUBMITTED'] as const) {
    assert.notEqual(statusAfterReviewerInvited(from), null, from);
  }
  assert.equal(statusAfterReviewerInvited('UNDER_REVIEW'), null);
  assert.equal(statusAfterReviewerInvited('REVISED_SUBMITTED'), 'RE_REVIEW');
  assert.equal(canTransitionManuscript('REVISED_SUBMITTED', 'RE_REVIEW', ['EDITOR']).allowed, true);
});

test('unclear peer-review wording falls back to the strictest model', () => {
  assert.equal(resolveReviewModel('Double-blind peer review, open access'), 'DOUBLE_ANONYMOUS');
  assert.equal(resolveReviewModel('Open access journal'), 'DOUBLE_ANONYMOUS');
  assert.equal(resolveReviewModel('Single-blind'), 'SINGLE_ANONYMOUS');
  assert.equal(resolveReviewModel('Open peer review'), 'OPEN');
  assert.equal(resolveReviewModel(null), 'DOUBLE_ANONYMOUS');
});
