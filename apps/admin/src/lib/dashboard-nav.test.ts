import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ROLE_DEFAULT_PERMISSIONS, type PermissionCode, type RoleName } from '@ijfma/shared-types';
import { buildNavForUser, isNavItemActive } from './dashboard-nav';
import type { EditorialPerson } from './editorial-tabs';
import { isPathAllowedForPortal, type PortalMode } from './portal-mode';
import { isPathAllowedForRoles } from './role-routing';

const EDITORIAL = ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD'];
const ROLES = [...EDITORIAL, 'SUPER_ADMIN', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CONTENT_ADMIN', 'CONTENT_EDITOR', 'READ_ONLY_AUDITOR', 'REVIEWER', 'AUTHOR'];
const MODES: PortalMode[] = ['admin', 'editorial', 'reviewer', 'unified'];

const build = (roles: string[], mode: PortalMode = 'unified', extra: Partial<EditorialPerson> = {}) => {
  const granted = new Set(roles.flatMap((role) => ROLE_DEFAULT_PERMISSIONS[role as RoleName] ?? []));
  const user = { roles, journalRoles: { a: roles }, taskScopes: {}, ...extra };
  return buildNavForUser(user, (code: PermissionCode) => granted.has(code), mode);
};
const links = (...args: Parameters<typeof build>) => build(...args).flatMap((section) => section.items.map((item) => item.href));

describe('dashboard menu', () => {
  it('never offers a page the person cannot open', () => {
    for (const mode of MODES) {
      for (const role of ROLES) {
        const hrefs = links([role, 'REVIEWER', 'AUTHOR'], mode);
        assert.equal(hrefs.includes('/account'), true, `${role} in ${mode}`);
        assert.equal(new Set(hrefs).size, hrefs.length, `${role} in ${mode} has no item twice`);
        for (const href of hrefs) {
          const path = href.split('?')[0];
          assert.ok(isPathAllowedForPortal(path, mode) && isPathAllowedForRoles(path, [role, 'REVIEWER', 'AUTHOR']), `${role} in ${mode}: ${href}`);
        }
      }
    }
  });

  it('is one editorial menu that shows each role its own tabs', () => {
    const tabs = (role: string) => links([role]).filter((href) => href.startsWith('/editorial')).map((href) => href.split('tab=')[1] ?? 'home');
    assert.deepEqual(tabs('CHIEF_EDITOR'), [
      'home', 'my-work', 'feedback', 'pages', 'navigation', 'profile', 'tasks', 'manuscripts', 'board', 'reviewers', 'analytics',
    ]);
    assert.deepEqual(tabs('MANAGING_EDITOR'), ['my-work', 'feedback', 'pages', 'navigation']);
    assert.deepEqual(tabs('EDITOR'), ['my-work', 'feedback']);
    assert.deepEqual(tabs('EDITORIAL_BOARD'), ['my-work', 'feedback']);
    for (const role of EDITORIAL) assert.equal(links([role]).some((href) => href.startsWith('/board')), false, role);
  });

  it('adds the tabs an open task needs', () => {
    assert.equal(links(['EDITORIAL_BOARD'], 'unified', { taskScopes: { a: ['CONTENT_PAGE'] } }).includes('/editorial?tab=pages'), true);
  });

  it('offers special issues and calls only to roles the API accepts', () => {
    for (const href of ['/special-issues', '/calls-for-papers']) {
      for (const role of EDITORIAL) assert.equal(links([role]).includes(href), role === 'MANAGING_EDITOR', `${role} ${href}`);
    }
  });

  it('still leads to the dashboard before somebody has a journal', () => {
    assert.equal(links(['CHIEF_EDITOR'], 'unified', { journalRoles: {} }).includes('/editorial'), true);
  });
});

describe('highlighted menu item', () => {
  const active = (pathname: string, search: string) =>
    build(['CHIEF_EDITOR']).flatMap((s) => s.items).filter((item) => isNavItemActive(item, pathname, search)).map((item) => item.href);

  it('is the open tab only', () => {
    assert.deepEqual(active('/editorial', ''), ['/editorial']);
    assert.deepEqual(active('/editorial', '?tab=pages'), ['/editorial?tab=pages']);
    assert.deepEqual(active('/editorial', '?tab=pages&journalId=1'), ['/editorial?tab=pages']);
    assert.deepEqual(active('/volumes', ''), ['/volumes']);
    assert.deepEqual(active('/volumes/1', ''), ['/volumes']);
  });
});
