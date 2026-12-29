import assert from 'node:assert/strict';
import test from 'node:test';
import type { JournalSettingsPublic, PublicPublicationJournalRef } from '@ijfma/shared-types';
import { serializeJsonLd } from './json-ld';
import { commonPolicyLinks } from './policy-links';
import { publicationBreadcrumbs, publicationIdentity } from './publication-identity';
import { sanitizeHtml } from './sanitize';

test('structured data cannot close its own script tag', () => {
  const data = { headline: '</script><script>alert(1)</script>\u2028&' };
  const json = serializeJsonLd(data);
  assert.equal(/[<>&\u2028]/.test(json), false);
  assert.deepEqual(JSON.parse(json), data);
});

test('CMS HTML is stripped of scripts and new tabs are isolated', () => {
  const clean = sanitizeHtml(
    '<p onclick="x()">Hi</p><img src=x onerror=alert(1)><a href="javascript:alert(1)">a</a>' +
      '<a href="https://example.org" target="_blank" rel="opener">b</a>',
  );
  assert.equal(/onclick|onerror|javascript:|<img/.test(clean), false);
  assert.match(clean, /rel="noopener noreferrer"/);
  assert.equal(clean.includes('rel="opener"'), false);
});

test('a publication is described by its own journal, never by the site default', () => {
  const settings = { journalName: 'Default', journalAbbreviation: 'DEF', issnOnline: '0000-0000' };
  const journal = { slug: 'abc', name: 'Journal ABC', acronym: 'ABC', issnOnline: null, issnPrint: null };
  const identity = publicationIdentity(
    journal as PublicPublicationJournalRef,
    settings as JournalSettingsPublic,
  );
  assert.equal(identity.name, 'Journal ABC');
  // A journal without an ISSN must not borrow another journal's.
  assert.equal(identity.issnOnline, null);
  assert.deepEqual(publicationBreadcrumbs(identity).map((item) => item.href), ['/', '/journals', '/journals/abc']);
  assert.equal(publicationIdentity(null, settings as JournalSettingsPublic).name, 'Default');
});

test('policy navigation falls back to the two required policies', () => {
  assert.equal(commonPolicyLinks([]).length, 2);
  const links = commonPolicyLinks([
    { slug: 'b', title: 'B', displayOrder: 2 },
    { slug: 'a', title: 'A', displayOrder: 1 },
  ]);
  assert.deepEqual(links.map((link) => link.label), ['A', 'B']);
});
