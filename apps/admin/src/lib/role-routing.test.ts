import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isPathAllowedForPortal, type PortalMode } from './portal-mode';
import {
  getHomeForRoles,
  getHomeForSession,
  getLoginForPath,
  getLoginForRoles,
  isLoginEntryRoute,
  isPathAllowedForRoles,
  isPublicAuthRoute,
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

  it('sends everybody from the start address to their own home', () => {
    for (const mode of MODES) {
      for (const role of [...ROLES, 'UNKNOWN_ROLE']) {
        const target = resolveSessionRedirect({ pathname: '/', tab: null, roles: [role], mode });
        assert.equal(target, getHomeForSession([role], mode), `${role} in ${mode}`);
        assert.notEqual(target, '/');
      }
    }
    assert.equal(resolveAuthorizedRedirect(['SUPER_ADMIN'], '/'), '/platform-admin');
  });

  it('opens the website home only to Super Admins', () => {
    for (const role of ROLES) assert.equal(isPathAllowedForRoles('/platform-admin/website', [role]), role === 'SUPER_ADMIN', role);
  });

  it('gives a person with an unused staff role the home of their other role', () => {
    assert.equal(getHomeForRoles(['JOURNAL_ADMIN', 'REVIEWER']), '/reviewer');
    assert.equal(getHomeForRoles(['CONTENT_EDITOR', 'EDITOR']), '/editorial');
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

  it('never returns to a sign-in screen, which would redirect forever', () => {
    for (const path of ['/login', '/login?next=/login', '/verify-otp', '/platform-admin/login', '/forgot-password']) {
      assert.equal(resolveAuthorizedRedirect(['CHIEF_EDITOR'], path), '/editorial', path);
      assert.equal(resolveAuthorizedRedirect(['SUPER_ADMIN'], path), '/platform-admin', path);
    }
  });

  it('keeps the return address inside the portal that was built', () => {
    assert.equal(resolveAuthorizedRedirect(['REVIEWER', 'AUTHOR'], '/author', 'reviewer'), '/reviewer');
    assert.equal(resolveAuthorizedRedirect(['REVIEWER', 'AUTHOR'], '/author', 'unified'), '/author');
  });
});

describe('sign-in page', () => {
  const HOMES: Record<string, string> = {
    SUPER_ADMIN: '/platform-admin', CHIEF_EDITOR: '/editorial', MANAGING_EDITOR: '/editorial', EDITOR: '/editorial',
    EDITORIAL_BOARD: '/editorial', PUBLISHER_ADMIN: '/account', JOURNAL_ADMIN: '/account', CONTENT_ADMIN: '/account',
    CONTENT_EDITOR: '/account', READ_ONLY_AUDITOR: '/account', REVIEWER: '/reviewer', AUTHOR: '/author',
  };

  it('is the same for every role except Super Admins, who have no password', () => {
    for (const role of ROLES) {
      assert.equal(getLoginForRoles([role]), role === 'SUPER_ADMIN' ? '/platform-admin/login' : '/login', role);
      assert.equal(getHomeForRoles([role]), HOMES[role], role);
      assert.equal(resolveAuthorizedRedirect([role], null), HOMES[role], role);
    }
    assert.equal(getLoginForRoles([]), '/login');
    assert.equal(getLoginForRoles(['CHIEF_EDITOR', 'SUPER_ADMIN']), '/platform-admin/login');
  });

  it('remembers the page that asked for it', () => {
    const next = (path: string) => new URL(getLoginForPath(path), 'http://x').searchParams.get('next');
    for (const path of ['/author', '/board', '/editorial/reviews/1', '/editorial?tab=feedback&x=1', '/articles']) {
      assert.equal(getLoginForPath(path).split('?')[0], '/login', path);
      assert.equal(next(path), path);
    }
    for (const path of ['/platform-admin', '/platform-admin/reviews/1']) {
      assert.equal(getLoginForPath(path), '/platform-admin/login');
    }
    // Nothing worth remembering: the start page, the sign-in screens, and addresses outside the dashboard.
    for (const path of ['/', '/login', '/login?next=/author', '/verify-otp', '//evil.example', '']) {
      assert.equal(getLoginForPath(path), '/login', path);
    }
  });

  it('is open to people who are not signed in', () => {
    for (const path of ['/login', '/platform-admin/login', '/verify-otp']) {
      assert.equal(isPublicAuthRoute(path) && isLoginEntryRoute(path), true, path);
    }
    for (const path of ['/author/register', '/reviewer/register', '/invitations/accept', '/reset-password']) {
      assert.equal(isPublicAuthRoute(path), true, path);
      assert.equal(isLoginEntryRoute(path), false, path);
    }
    assert.equal(isPublicAuthRoute('/author'), false);
  });
});
