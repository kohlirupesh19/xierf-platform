import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { legacyRedirects } from '../../legacy-redirects';
import { resolveAuthorizedRedirect } from './role-routing';

const OLD_SIGN_IN_PAGES: Array<[path: string, role: string, home: string]> = [
  ['/editorial/login', 'CHIEF_EDITOR', '/editorial'],
  ['/board/login', 'EDITORIAL_BOARD', '/editorial'],
  ['/editor/login', 'EDITOR', '/editorial'],
  ['/reviewer/login', 'REVIEWER', '/reviewer'],
  ['/author/login', 'AUTHOR', '/author'],
];

describe('old sign-in addresses', () => {
  it('lead to the one sign-in page and still open the same workspace', () => {
    for (const [source, role, home] of OLD_SIGN_IN_PAGES) {
      const rule = legacyRedirects.find((r) => r.source === source && r.missing);
      assert.ok(rule, source);
      const target = new URL(rule.destination, 'http://x');
      assert.equal(target.pathname, '/login');
      assert.equal(resolveAuthorizedRedirect([role], target.searchParams.get('next')), home);
      // Somebody with another start page still reaches the workspace whose address they used.
      if (role !== 'EDITOR') assert.equal(resolveAuthorizedRedirect([role, 'AUTHOR', 'REVIEWER'], target.searchParams.get('next')), home);
    }
  });

  it('keep a return address that is already in the link', () => {
    for (const [source] of OLD_SIGN_IN_PAGES) {
      const rules = legacyRedirects.filter((r) => r.source === source);
      assert.equal(rules.length, 2);
      assert.equal(rules[1].destination, '/login', 'the original query is passed on');
    }
  });

  it('include the old Editorial Board page, which is a tab now', () => {
    for (const source of ['/board', '/editor']) {
      assert.deepEqual(legacyRedirects.filter((r) => r.source === source).map((r) => r.destination), ['/editorial?tab=my-work'], source);
    }
  });

  it('are never cached by browsers and leave the Super Admin page alone', () => {
    assert.equal(legacyRedirects.every((r) => r.permanent === false), true);
    assert.equal(legacyRedirects.some((r) => r.source.startsWith('/platform-admin')), false);
  });
});
