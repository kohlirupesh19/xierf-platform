import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml, renderManuscriptSubmittedEmail } from './email-templates';
import { sanitizeSubject } from './mailer.module';

test('subjects cannot carry extra mail headers', () => {
  const subject = sanitizeSubject('Update\r\nBcc: victim@example.org');
  assert.equal(/[\r\n]/.test(subject), false);
  assert.equal(sanitizeSubject('x'.repeat(5000)).length, 250);
});

test('user-supplied text is escaped in email bodies', () => {
  assert.equal(escapeHtml('"><img src=x>'), '&quot;&gt;&lt;img src=x&gt;');
  const email = renderManuscriptSubmittedEmail(
    {
      applicationName: 'XIERF',
      primaryColor: '#000',
      accentColor: '#111',
      supportEmail: 'support@example.org',
      dashboardUrl: 'https://admin.example.org',
    },
    {
      authorName: '<b>Author</b>',
      journalName: 'Journal',
      manuscriptNumber: 'J-2026-0001',
      title: '<script>alert(1)</script>',
      portalUrl: 'https://admin.example.org/author',
    },
  );
  assert.equal(email.html.includes('<script>'), false);
  assert.equal(email.html.includes('<b>Author</b>'), false);
});
