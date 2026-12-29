import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPathAllowedForPortal, type PortalMode } from './portal-mode';
import {
  getHomeForSession,
  isPathAllowedForRoles,
  resolveAuthorizedRedirect,
  resolveSessionRedirect,
} from './role-routing';

const ROLES = [
  'SUPER_ADMIN', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR',
  'EDITORIAL_BOARD', 'CONTENT_ADMIN', 'CONTENT_EDITOR', 'READ_ONLY_AUDITOR', 'REVIEWER', 'AUTHOR',
];
const MODES: PortalMode[] = ['admin', 'editorial', 'reviewer', 'unified'];

describe('route guard', () => {
  it('keeps each role out of areas that are not theirs', () => {
    assert.equal(isPathAllowedForRoles('/platform-admin/policies', ['CHIEF_EDITOR']), false);
    assert.equal(isPathAllowedForRoles('/administrators', ['JOURNAL_ADMIN']), false);
    assert.equal(isPathAllowedForRoles('/articles', ['AUTHOR']), false);
    assert.equal(isPathAllowedForRoles('/', ['REVIEWER']), false);
    assert.equal(isPathAllowedForRoles('/editorial', ['JOURNAL_ADMIN']), false);
    assert.equal(isPathAllowedForRoles('/editorial/reviews/1', ['JOURNAL_ADMIN']), true);
    // A shared prefix is not the same section.
    assert.equal(isPathAllowedForRoles('/editorial-board', ['JOURNAL_ADMIN']), true);
    assert.equal(isPathAllowedForRoles('/account', ['AUTHOR']), true);
  });

  it('never sends a user to a screen that would redirect again', () => {
    for (const mode of MODES) {
      for (const role of [...ROLES, 'UNKNOWN_ROLE']) {
        const home = getHomeForSession([role], mode);
        assert.ok(isPathAllowedForPortal(home, mode) && isPathAllowedForRoles(home, [role]), `${role} in ${mode}: ${home}`);
        assert.equal(resolveSessionRedirect({ pathname: home, tab: null, roles: [role], mode }), null);
      }
    }
  });

  it('holds users with a pending password change or MFA enrolment on the right account tab', () => {
    const base = { roles: ['CHIEF_EDITOR'], mode: 'unified' as const };
    assert.equal(
      resolveSessionRedirect({ ...base, pathname: '/editorial', tab: null, mustChangePassword: true, requireMfaReenroll: true }),
      '/account?tab=password',
    );
    assert.equal(resolveSessionRedirect({ ...base, pathname: '/account', tab: 'password', mustChangePassword: true }), null);
    assert.equal(resolveSessionRedirect({ ...base, pathname: '/account', tab: 'password', requireMfaReenroll: true }), '/account?tab=mfa');
  });

  it('ignores external and unauthorized return addresses after sign-in', () => {
    assert.equal(resolveAuthorizedRedirect(['AUTHOR'], '//evil.example'), '/author');
    assert.equal(resolveAuthorizedRedirect(['AUTHOR'], '/\\evil.example'), '/author');
    assert.equal(resolveAuthorizedRedirect(['AUTHOR'], '/platform-admin'), '/author');
    assert.equal(resolveAuthorizedRedirect(['CHIEF_EDITOR'], '/editorial?tab=pages'), '/editorial?tab=pages');
  });
});
