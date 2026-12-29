import assert from 'node:assert/strict';
import test from 'node:test';
import { assertPublishOnly, substantiveChanges } from './approval-snapshot';
import { DECISION_PRECONDITIONS } from './supervisory.service';

test('an edit after approval is detected, workflow changes are not', () => {
  const approved = { title: 'A', abstract: 'x', status: 'DRAFT', publicationDate: null };
  assert.deepEqual(substantiveChanges('ARTICLE', approved, { ...approved, title: 'B' }), ['title']);
  assert.deepEqual(
    substantiveChanges('ARTICLE', approved, { ...approved, status: 'PUBLISHED', publicationDate: '2026-12-29' }),
    [],
  );
});

test('fields added to snapshots later do not invalidate older approvals', () => {
  assert.deepEqual(substantiveChanges('ISSUE', { title: 'A' }, { title: 'A', coverImageId: 'new' }), []);
});

test('publishing may not smuggle in unreviewed edits', () => {
  const existing = { status: 'DRAFT', title: 'Approved title', publicationDate: new Date('2026-12-01') };
  assert.throws(() => assertPublishOnly(existing, { status: 'PUBLISHED', title: 'Something else' }), /title/);
  assert.doesNotThrow(() =>
    assertPublishOnly(existing, {
      status: 'PUBLISHED',
      title: 'Approved title',
      publicationDate: '2026-12-01T00:00:00.000Z',
    }),
  );
});

test('finished reviews cannot be approved again', () => {
  for (const status of ['APPROVED', 'REJECTED', 'SUPERSEDED', 'CHANGES_REQUESTED'] as const) {
    assert.equal(DECISION_PRECONDITIONS.APPROVE.includes(status), false, status);
  }
  assert.equal(DECISION_PRECONDITIONS.APPROVE.includes('PENDING_REVIEW'), true);
  assert.equal(DECISION_PRECONDITIONS.REQUEST_CHANGES.includes('APPROVED'), true);
});
