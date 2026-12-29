import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ApiError } from './api';
import { blockingItems, describeApproval, describeSubmission } from './volume-bundle';

const item = { type: 'ARTICLE', id: 'a1', title: 'Paper' };

describe('blockingItems', () => {
  it('returns the items the API refused a volume for', () => {
    assert.deepEqual(blockingItems(new ApiError(409, 'Refused', [item] as never)), [item]);
  });

  it('ignores other errors and malformed entries', () => {
    assert.deepEqual(blockingItems(new ApiError(409, 'Changed by someone else')), []);
    assert.deepEqual(blockingItems(new ApiError(400, 'Invalid', [{ path: 'volumeId', message: 'Invalid uuid' }])), []);
    assert.deepEqual(blockingItems(new ApiError(400, 'Invalid', ['text'])), []);
    assert.deepEqual(blockingItems(new Error('offline')), []);
  });
});

describe('result messages', () => {
  it('count what was done and what was left alone', () => {
    assert.equal(
      describeApproval('AI Volume 1', { approvedItems: 4, approvedIssues: 1, approvedArticles: 2, alreadyApproved: 0 }),
      'Approved AI Volume 1 with 1 issue(s) and 2 article(s).',
    );
    assert.equal(
      describeSubmission('Volume 1', { submittedItems: 1, submittedIssues: 0, submittedArticles: 1, alreadyApproved: 3 }),
      'Volume 1 sent for Super Admin approval with 0 issue(s) and 1 article(s). 3 item(s) were already approved.',
    );
  });

  it('say so when there was nothing left to do', () => {
    assert.equal(
      describeApproval('Volume 1', { approvedItems: 0, approvedIssues: 0, approvedArticles: 0, alreadyApproved: 3 }),
      'Everything in Volume 1 is already approved.',
    );
    assert.equal(
      describeSubmission('Volume 1', { submittedItems: 0, submittedIssues: 0, submittedArticles: 0, alreadyApproved: 3 }),
      'Everything in Volume 1 is already approved.',
    );
  });
});
