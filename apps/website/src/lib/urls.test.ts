import assert from 'node:assert/strict';
import test from 'node:test';
import {
  doiHref,
  downloadHref,
  mailtoHref,
  orcidHref,
  resolveSubmissionTarget,
  safeHref,
  safeHttpUrl,
} from './urls';

const HOSTILE = [
  'javascript:alert(1)',
  ' JavaScript:alert(1)',
  'java\tscript:alert(1)',
  'java\nscript:alert(1)',
  '\u0001javascript:alert(1)',
  'data:text/html,<script>alert(1)</script>',
  'vbscript:msgbox(1)',
  '//evil.example',
  '/\\evil.example',
  '/ok\\..\\evil',
  'mailto:"><script>@x',
  '',
  null,
  undefined,
];

test('hostile addresses never become links', () => {
  for (const raw of HOSTILE) {
    assert.equal(safeHref(raw), null, String(raw));
    assert.equal(safeHttpUrl(raw), null, String(raw));
    assert.equal(resolveSubmissionTarget(raw), null, String(raw));
  }
});

test('ordinary addresses are kept', () => {
  for (const ok of ['https://example.org/a?b=c', 'http://example.org', '/journals/x', '#top', 'mailto:a@example.org']) {
    assert.equal(safeHref(ok), ok);
  }
  assert.equal(safeHttpUrl('/journals/x'), null);
});

test('submission targets accept an email, mailto link or web address', () => {
  assert.deepEqual(resolveSubmissionTarget('editor@example.org', 'ABC'), {
    href: `mailto:editor@example.org?subject=${encodeURIComponent('Manuscript Submission — ABC')}`,
    isEmail: true,
    email: 'editor@example.org',
  });
  assert.equal(resolveSubmissionTarget('mailto:e@example.org?subject=Hi')?.href, 'mailto:e@example.org?subject=Hi');
  assert.equal(resolveSubmissionTarget('https://forms.example.org/x')?.isEmail, false);
});

test('identifier and download links are normalised', () => {
  assert.equal(orcidHref('0000-0002-1825-009x'), 'https://orcid.org/0000-0002-1825-009X');
  assert.equal(orcidHref('https://orcid.org/0000-0002-1825-0097'), 'https://orcid.org/0000-0002-1825-0097');
  assert.equal(orcidHref('https://evil.example/'), null);
  assert.equal(downloadHref('https://api.example.org/m/1?v=2'), 'https://api.example.org/m/1?v=2&download=1');
  assert.equal(doiHref('10.1000/ab c'), 'https://doi.org/10.1000/ab%20c');
  assert.equal(mailtoHref('a@example.org?bcc=x@example.org'), null);
});
