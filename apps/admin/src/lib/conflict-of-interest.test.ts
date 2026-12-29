import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isOwnManuscript } from './conflict-of-interest';

describe('isOwnManuscript', () => {
  const paper = { accessLevel: 'CHIEF', author: { email: 'Author@Uni.edu' }, coAuthors: [{ email: 'co@uni.edu' }, { email: null }] };

  it('recognises authors and co-authors whatever access level was returned', () => {
    assert.equal(isOwnManuscript('author@uni.edu ', paper), true);
    assert.equal(isOwnManuscript('CO@uni.edu', paper), true);
    assert.equal(isOwnManuscript(null, { ...paper, accessLevel: 'AUTHOR' }), true);
  });

  it('leaves other editors alone and never matches a missing address', () => {
    assert.equal(isOwnManuscript('editor@uni.edu', paper), false);
    assert.equal(isOwnManuscript('', { accessLevel: 'CHIEF', author: null, coAuthors: [{ email: '' }] }), false);
  });
});
