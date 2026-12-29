/**
 * End-to-end security checks over HTTP against a real PostgreSQL database.
 *
 * Skipped unless TEST_DATABASE_URL points at a migrated and seeded throwaway database whose name contains
 * "test"; the tests write fixtures, so they refuse to run against anything else.
 */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before, describe } from 'node:test';
import type { INestApplication } from '@nestjs/common';
import argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import type { PrismaClient } from '@prisma/client';

const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl && !new URL(databaseUrl).pathname.includes('test')) {
  throw new Error('TEST_DATABASE_URL must name a throwaway database whose name contains "test".');
}

interface Client {
  id: string;
  email: string;
  call: (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any; headers: Headers }>;
  upload: (url: string, bytes: string, fileName: string) => Promise<{ status: number; body: any }>;
}

function assertOk(response: { status: number; body: unknown }): void {
  assert.equal(response.status >= 200 && response.status < 300, true, `${response.status} ${JSON.stringify(response.body)}`);
}

const PDF = '%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF';
const run = crypto.randomBytes(4).toString('hex');

describe('security flows over HTTP', { skip: databaseUrl ? false : 'TEST_DATABASE_URL is not set' }, () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let base: string;
  let storageDir: string;
  let journalA: { id: string; slug: string };
  let journalB: { id: string; slug: string };
  let hidden: { id: string; slug: string };

  async function createJournal(tag: string, visible = true): Promise<{ id: string; slug: string }> {
    return prisma.journal.create({
      data: {
        name: `Journal ${tag} ${run}`,
        acronym: `${tag}${run}`.toUpperCase(),
        standardAbbreviation: `J. ${tag}. ${run}`,
        slug: `${tag}-${run}`.toLowerCase(),
        issnOnline: '1234-5678',
        peerReviewModel: 'Double-blind peer review',
        status: visible ? 'ACTIVE' : 'DRAFT',
        isPublic: visible,
      },
      select: { id: true, slug: true },
    });
  }

  async function signIn(tag: string, globalRole: string, journalRoles: Record<string, string> = {}): Promise<Client> {
    const roleId = async (name: string) => (await prisma.role.findUniqueOrThrow({ where: { name } })).id;
    const user = await prisma.adminUser.create({
      data: {
        email: `${tag}-${run}@example.org`,
        fullName: `Person ${tag}`,
        accountStatus: 'ACTIVE',
        approvalStatus: 'APPROVED',
        twoFactorEnabled: true,
        isReviewerEligible: globalRole === 'REVIEWER',
        userRoles: { create: { roleId: await roleId(globalRole) } },
      },
    });
    for (const [journalId, role] of Object.entries(journalRoles)) {
      await prisma.userJournalAssignment.create({
        data: { userId: user.id, journalId, roleId: await roleId(role) },
      });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        csrfToken,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const auth = { Cookie: `ijfma_session=${token}`, 'X-CSRF-Token': csrfToken };
    const read = async (res: Response) => {
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    };
    return {
      id: user.id,
      email: user.email,
      call: async (method, url, body) => {
        const res = await fetch(`${base}${url}`, {
          method,
          headers: { ...auth, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: res.status, body: await read(res), headers: res.headers };
      },
      upload: async (url, bytes, fileName) => {
        const form = new FormData();
        form.append('file', new Blob([bytes]), fileName);
        const res = await fetch(`${base}${url}`, { method: 'POST', headers: auth, body: form });
        return { status: res.status, body: await read(res) };
      },
    };
  }

  const getPublic = async (url: string): Promise<any> => (await fetch(`${base}/public${url}`)).json();

  const submission = (journalId: string, extra: object = {}) => ({
    journalId,
    title: `A careful study of agents ${run}`,
    abstract: 'A sufficiently long abstract describing the method, the data and the results of the study. '.repeat(3),
    keywords: ['agents', 'testing', 'safety'],
    submitImmediately: true,
    ...extra,
  });

  before(async () => {
    storageDir = mkdtempSync(path.join(os.tmpdir(), 'xierf-test-'));
    Object.assign(process.env, {
      DATABASE_URL: databaseUrl,
      NODE_ENV: 'test',
      LOCAL_STORAGE_DIR: storageDir,
      STORAGE_PROVIDER: 'local',
      ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
      SESSION_COOKIE_NAME: 'ijfma_session',
      DEV_DISABLE_AUTH: 'false',
      // Never send real mail or call a real website from tests.
      SMTP_HOST: '',
      WEBSITE_REVALIDATE_URL: '',
    });
    const [{ NestFactory }, { AppModule }, { PrismaService }] = await Promise.all([
      import('@nestjs/core'),
      import('../app.module'),
      import('../prisma/prisma.module'),
    ]);
    app = await NestFactory.create(AppModule, { logger: ['error'] });
    app.setGlobalPrefix('api');
    app.use(cookieParser());
    await app.listen(0, '127.0.0.1');
    base = `${await app.getUrl()}/api`;
    prisma = app.get(PrismaService);
    [journalA, journalB, hidden] = [
      await createJournal('AAA'),
      await createJournal('BBB'),
      await createJournal('HID', false),
    ];
  });

  after(async () => {
    await app?.close();
    if (storageDir) rmSync(storageDir, { recursive: true, force: true });
  });

  test('an editor cannot read, change or create content in another journal', async () => {
    const editorA = await signIn('editor-a', 'EDITOR', { [journalA.id]: 'EDITOR' });
    const foreign = await prisma.article.create({
      data: { title: `Foreign ${run}`, slug: `foreign-${run}`, abstract: 'x', journalId: journalB.id },
    });
    assert.equal((await editorA.call('GET', `/admin/articles/${foreign.id}`)).status, 403);
    assert.equal((await editorA.call('PATCH', `/admin/articles/${foreign.id}`, { title: 'Hijacked title' })).status, 403);
    assert.equal((await editorA.call('GET', `/admin/articles?journalId=${journalB.id}`)).status, 403);
    const own = await editorA.call('GET', '/admin/articles');
    assert.equal(own.status, 200);
    assert.equal(own.body.data.some((a: { id: string }) => a.id === foreign.id), false);
    const volume = { volumeNumber: 1, publicationYear: 2026 };
    assert.equal((await editorA.call('POST', '/admin/volumes', { ...volume, journalId: journalB.id })).status, 403);
    assert.equal((await editorA.call('POST', '/admin/volumes', { ...volume, journalId: journalA.id })).status, 201);
  });

  test('unpublished journals stay invisible on the public API', async () => {
    const article = await prisma.article.create({
      data: { title: `Secret ${run}`, slug: `secret-${run}`, abstract: 'x', status: 'PUBLISHED', journalId: hidden.id },
    });
    const get = async (url: string) => (await fetch(`${base}/public${url}`)).status;
    assert.equal(await get(`/articles/${article.slug}`), 404);
    assert.equal(await get(`/journals/${hidden.slug}`), 404);
    const search = await getPublic(`/search?q=Secret%20${run}`);
    assert.equal(search.meta.total, 0);
    const sitemap = await getPublic('/sitemap-data');
    assert.equal(JSON.stringify(sitemap).includes(article.slug), false);
    assert.equal(sitemap.journals.some((j: { slug: string }) => j.slug === hidden.slug), false);
    assert.equal(sitemap.journals.some((j: { slug: string }) => j.slug === journalA.slug), true);
  });

  test('public articles cite their own journal', async () => {
    const slug = `cited-${run}`;
    await prisma.article.create({
      data: { title: 'Cited', slug, abstract: 'x', status: 'PUBLISHED', publicationYear: 2026, journalId: journalB.id },
    });
    const article = await getPublic(`/articles/${slug}`);
    assert.equal(article.journal.slug, journalB.slug);
    assert.match(article.citations.apa, new RegExp(`Journal BBB ${run}`));
  });

  test('a manuscript stays private and reviewers never learn who wrote it', async () => {
    const author = await signIn('author', 'AUTHOR');
    const chief = await signIn('chief', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    const chiefB = await signIn('chief-b', 'CHIEF_EDITOR', { [journalB.id]: 'CHIEF_EDITOR' });
    const reviewer = await signIn('reviewer', 'REVIEWER', { [journalA.id]: 'REVIEWER' });

    const file = await author.upload('/editorial/manuscripts/upload', PDF, 'Jane_Doe_MIT.pdf');
    assertOk(file);
    assert.equal((await author.upload('/editorial/manuscripts/upload', '<html></html>', 'x.pdf')).status, 400);
    assert.equal((await fetch(`${base}/public/media/${file.body.id}`)).status, 404);
    assert.equal((await chiefB.upload('/editorial/manuscripts/upload', PDF, 'x.pdf')).status, 403);

    const created = await author.call(
      'POST',
      '/editorial/manuscripts',
      submission(journalA.id, { mediaFileId: file.body.id }),
    );
    assertOk(created);
    const id: string = created.body.id;
    const fileUrl = `/editorial/manuscripts/${id}/files/${file.body.id}`;

    // The same upload cannot be attached twice, nor by somebody else.
    const reuse = submission(journalA.id, { mediaFileId: file.body.id });
    assert.equal((await author.call('POST', '/editorial/manuscripts', reuse)).status, 400);

    assert.equal((await chiefB.call('GET', `/editorial/manuscripts/${id}`)).status, 403);
    assert.equal((await chiefB.call('GET', fileUrl)).status, 403);
    assert.equal((await reviewer.call('GET', fileUrl)).status, 403);
    const search = await chiefB.call('GET', `/editorial/manuscripts?q=${run}`);
    assert.equal(search.status, 200);
    assert.equal(search.body.data.length, 0);

    const seenByChief = await chief.call('GET', `/editorial/manuscripts/${id}`);
    assert.equal(seenByChief.status, 200);
    const editor = await signIn('handling', 'EDITOR', { [journalA.id]: 'EDITOR' });
    for (const target of [author.id, chiefB.id]) {
      const refused = await chief.call('POST', `/editorial/manuscripts/${id}/assign-editor`, { editorId: target });
      assert.equal(refused.status, 400);
    }
    const assigned = await chief.call('POST', `/editorial/manuscripts/${id}/assign-editor`, { editorId: editor.id });
    assertOk(assigned);

    const inviteUrl = `/editorial/manuscripts/${id}/reviewers`;
    const selfReview = await editor.call('POST', inviteUrl, { reviewerId: author.id });
    assert.equal(selfReview.status, 400, JSON.stringify(selfReview.body));
    const invited = await editor.call('POST', inviteUrl, { reviewerId: reviewer.id });
    assertOk(invited);

    // An invitation alone does not open the paper.
    assert.equal((await reviewer.call('GET', fileUrl)).status, 403);
    const { id: assignmentId } = await prisma.reviewerAssignment.findFirstOrThrow({ where: { manuscriptId: id } });
    const respondUrl = `/editorial/reviewer/assignments/${assignmentId}/respond`;
    const accepted = await reviewer.call('POST', respondUrl, { action: 'ACCEPT' });
    assertOk(accepted);
    assert.equal((await reviewer.call('POST', respondUrl, { action: 'DECLINE' })).status, 400);

    const download = await reviewer.call('GET', fileUrl);
    assert.equal(download.status, 200);
    const disposition = download.headers.get('content-disposition') ?? '';
    assert.equal(/jane|doe|mit/i.test(disposition), false, disposition);
    assert.match(download.headers.get('cache-control') ?? '', /no-store/);

    const list = await reviewer.call('GET', '/editorial/reviewer/assignments');
    assertOk(list);
    assert.equal(JSON.stringify(list.body).includes(author.email), false);
    assert.equal(JSON.stringify(list.body).includes('Person author'), false);

    // The author learns neither the reviewer nor the handling editor.
    const authorView = JSON.stringify((await author.call('GET', `/editorial/manuscripts/${id}`)).body);
    assert.equal(authorView.includes('Person reviewer'), false);
    assert.equal(authorView.includes('Person handling'), false);

    const statusNow = async () => (await prisma.manuscript.findUniqueOrThrow({ where: { id } })).status;
    const report = { recommendation: 'MAJOR_REVISION', commentsToAuthor: 'Please extend the evaluation section.' };
    const reviewUrl = `/editorial/reviewer/assignments/${assignmentId}/review`;
    assertOk(await reviewer.call('POST', reviewUrl, { ...report, isDraft: true }));
    const draftSeen = JSON.stringify((await chief.call('GET', `/editorial/manuscripts/${id}`)).body);
    assert.equal(draftSeen.includes('Please extend'), false, 'draft reports stay with the reviewer');
    assertOk(await reviewer.call('POST', reviewUrl, report));
    assert.equal((await reviewer.call('POST', reviewUrl, report)).status, 400);
    assert.equal(await statusNow(), 'REVIEWS_RECEIVED');

    const decision = { decision: 'REVISION_REQUESTED', decisionLetter: 'Please revise the evaluation section.' };
    const decideUrl = `/editorial/manuscripts/${id}/decisions`;
    assert.equal((await editor.call('POST', decideUrl, decision)).status, 403);
    assertOk(await chief.call('POST', decideUrl, decision));
    assert.equal((await chief.call('POST', decideUrl, { ...decision, decision: 'ACCEPTED' })).status, 400);

    const reviseUrl = `/editorial/manuscripts/${id}/revise`;
    const revision = { authorResponse: 'We extended the evaluation as requested.' };
    assert.equal((await chief.call('POST', reviseUrl, revision)).status, 403);
    assertOk(await author.call('POST', reviseUrl, revision));
    assert.equal(await statusNow(), 'REVISED_SUBMITTED');
  });

  test('no list endpoint fails for any role', async () => {
    const stack = app.getHttpAdapter().getInstance().router.stack as Array<{
      route?: { path: string; methods: Record<string, boolean> };
    }>;
    const paths = stack
      .filter((layer) => layer.route?.methods.get && !layer.route.path.includes(':'))
      .map((layer) => (layer.route as { path: string }).path.replace(/^\/api/, ''));
    assert.equal(paths.length > 40, true, `found ${paths.length} endpoints`);
    const clients = [
      await signIn('sweep-super', 'SUPER_ADMIN'),
      await signIn('sweep-chief', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' }),
      await signIn('sweep-reviewer', 'REVIEWER', { [journalA.id]: 'REVIEWER' }),
      await signIn('sweep-author', 'AUTHOR'),
    ];
    const failures: string[] = [];
    for (const client of clients) {
      for (const url of paths) {
        const { status } = await client.call('GET', url);
        if (status >= 500) failures.push(`${client.email} ${url} ${status}`);
      }
    }
    assert.deepEqual(failures, []);
  });

  test('an editor who co-wrote a paper cannot decide on it', async () => {
    const author = await signIn('author-coi', 'AUTHOR');
    const chief = await signIn('chief-coi', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    const created = await author.call(
      'POST',
      '/editorial/manuscripts',
      submission(journalA.id, { coAuthors: [{ fullName: 'Person chief-coi', email: chief.email.toUpperCase() }] }),
    );
    assertOk(created);
    const decision = {
      decision: 'REJECTED',
      decisionLetter: 'We regret that this manuscript does not fit the scope of the journal at this time.',
    };
    const refused = await chief.call('POST', `/editorial/manuscripts/${created.body.id}/decisions`, decision);
    assert.equal(refused.status, 403, JSON.stringify(refused.body));
    assert.match(JSON.stringify(refused.body), /Conflict of interest/);
  });

  test('simultaneous submissions get different manuscript numbers', async () => {
    const author = await signIn('author-race', 'AUTHOR');
    const results = await Promise.all(
      Array.from({ length: 5 }, () => author.call('POST', '/editorial/manuscripts', submission(journalB.id))),
    );
    assert.deepEqual(results.map((r) => r.status), [201, 201, 201, 201, 201]);
    assert.equal(new Set(results.map((r) => r.body.manuscriptNumber)).size, 5);
  });

  test('chief editors invite only below their own rank and only for their journal', async () => {
    const chief = await signIn('chief-inv', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    const invite = (journalId: string, roleName: string) =>
      chief.call('POST', '/editorial/invitations', { 
        email: `${roleName}-${run}@example.org`.toLowerCase(),
        fullName: 'Invited Person',
        roleName,
        journalId,
      });
    assert.equal((await invite(journalA.id, 'CHIEF_EDITOR')).status, 403);
    assert.equal((await invite(journalB.id, 'EDITOR')).status, 403);
    const allowed = await invite(journalA.id, 'EDITOR');
    assertOk(allowed);
  });

  test('approved content that changed must be approved again before publishing', async () => {
    const chief = await signIn('chief-pub', 'MANAGING_EDITOR', { [journalA.id]: 'MANAGING_EDITOR' });
    const superAdmin = await signIn('super', 'SUPER_ADMIN');
    const article = await prisma.article.create({
      data: { title: `Pending ${run}`, slug: `pending-${run}`, abstract: 'Original', journalId: journalA.id },
    });
    const url = `/admin/articles/${article.id}`;
    const publish = () => chief.call('POST', `${url}/publish`, {});
    const approve = () =>
      superAdmin.call('POST', '/supervisory/publications/decide', {
        resourceType: 'ARTICLE',
        resourceId: article.id,
        decision: 'APPROVE',
      });

    assert.equal((await publish()).status, 409);
    const first = await approve();
    assertOk(first);

    const edited = await chief.call('PATCH', url, { abstract: 'Rewritten after approval, long enough to be valid.' });
    assertOk(edited);
    assert.equal((await publish()).status, 409);
    assert.equal((await prisma.article.findUniqueOrThrow({ where: { id: article.id } })).status, 'DRAFT');

    const second = await approve();
    assertOk(second);
    const stored = await prisma.article.findUniqueOrThrow({ where: { id: article.id } });
    assert.equal(stored.abstract.startsWith('Rewritten'), true);
  });

  test('supervisory threads of another journal are closed to a chief editor', async () => {
    const chief = await signIn('chief-sup', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    assert.equal((await chief.call('GET', `/supervisory/messages?journalId=${journalB.id}`)).status, 403);
    assert.equal((await chief.call('GET', `/supervisory/messages?journalId=${journalA.id}`)).status, 200);
  });

  test('signed-in users can change their password and manage step-up security', async () => {
    const member = await signIn('temp-password', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    const temporary = `Temporary-${run}-pass1!`;
    await prisma.adminUser.update({
      where: { id: member.id },
      data: { passwordHash: await argon2.hash(temporary), mustChangePassword: true },
    });
    assert.equal((await member.call('GET', '/auth/notifications')).status, 403);

    const change = (currentPassword: string) =>
      member.call('POST', '/auth/password/change', { currentPassword, newPassword: `Replacement-${run}-pass2!` });
    assert.equal((await change('not the password')).status, 401);
    assertOk(await change(temporary));
    assert.equal((await member.call('GET', '/auth/notifications')).status, 200);

    const regenerate = (currentPassword: string) =>
      member.call('POST', '/auth/security/recovery-codes/regenerate', { currentPassword });
    assert.equal((await regenerate('not the password')).status, 401);
    const codes = await regenerate(`Replacement-${run}-pass2!`);
    assertOk(codes);
    assert.equal(codes.body.recoveryCodes.length, 10);
  });

  test('the website may show public PDFs inside its article page', async () => {
    const editor = await signIn('pdf-editor', 'MANAGING_EDITOR', { [journalA.id]: 'MANAGING_EDITOR' });
    const uploaded = await editor.upload(`/admin/media/upload?visibility=PUBLIC&expectedKind=pdf&journalId=${journalA.id}`, PDF, 'paper.pdf');
    assertOk(uploaded);
    const res = await fetch(`${base}/public/media/${uploaded.body.id}`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/pdf');
    assert.match(res.headers.get('content-disposition') ?? '', /^inline/);
    // The website runs on another origin, so SAMEORIGIN or DENY would leave the PDF frame empty.
    assert.equal(res.headers.get('x-frame-options'), null);
  });

  test('journal staff cannot change a board profile that is not theirs', async () => {
    const chief = await signIn('board-chief', 'JOURNAL_ADMIN', { [journalA.id]: 'JOURNAL_ADMIN' });
    const profile = { fullName: 'Prof Shared', role: 'ASSOCIATE_EDITOR', isPublished: true };
    const shared = await prisma.editorialBoardMember.create({ data: { fullName: 'Prof Shared', role: 'ASSOCIATE_EDITOR' } });
    assert.equal((await chief.call('PATCH', `/admin/editorial-board/${shared.id}`, { institution: 'X' })).status, 403);
    assert.equal((await chief.call('DELETE', `/admin/editorial-board/${shared.id}`)).status, 403);
    const appoint = (memberId: string) => chief.call('POST', '/admin/editorial-board/assignments', { memberId, journalId: journalA.id });
    assert.equal((await appoint(shared.id)).status, 403);
    const own = await chief.call('POST', '/admin/editorial-board', profile);
    assertOk(own);
    assertOk(await appoint(own.body.id));
    assertOk(await chief.call('PATCH', `/admin/editorial-board/${own.body.id}`, { institution: 'X' }));
  });

  test('malformed input is answered with 400, not a server error', async () => {
    const chief = await signIn('input-chief', 'CHIEF_EDITOR', { [journalA.id]: 'CHIEF_EDITOR' });
    const pages = `/admin/journals/${journalA.id}/pages`;
    assert.equal((await chief.call('POST', pages, { title: { a: 1 }, contentHtml: '<p>x</p>' })).status, 400);
    assert.equal((await chief.call('POST', pages, { title: 'Page', contentHtml: `a${String.fromCharCode(0)}b` })).status, 400);
    const status = async (url: string) => (await fetch(`${base}/public${url}`)).status;
    assert.equal(await status('/search?q=a&q=b'), 400);
    assert.equal(await status('/issues?q=%00'), 400);
    assert.equal(await status('/issues?year=99999999999&page=99999999999999999999'), 200);
  });

  test('search finds articles by text, keyword and author, and never hidden ones', async () => {
    const word = `Zyx${run}`;
    const add = (slug: string, journalId: string, title: string, author: string) =>
      prisma.article.create({
        data: {
          slug: `${slug}-${run}`,
          title,
          journalId,
          abstract: 'Text',
          status: 'PUBLISHED',
          keywords: slug === 'by-keyword' ? [word] : [],
          articleAuthors: { create: { author: { create: { fullName: author } } } },
        },
      });
    await add('by-title', journalA.id, `About ${word} systems`, 'Someone Else');
    await add('by-author', journalA.id, 'Unrelated title', `Ada ${word}`);
    await add('by-keyword', journalA.id, 'Another title', 'Someone Else');
    await add('in-hidden', hidden.id, 'Unrelated title', `Ada ${word}`);
    const slugs = async (query: string): Promise<string[]> =>
      (await getPublic(`/search?q=${query}`)).data.map((a: { slug: string }) => a.slug.replace(`-${run}`, '')).sort();
    assert.deepEqual(await slugs(word.toLowerCase()), ['by-author', 'by-title']);
    assert.deepEqual(await slugs(word), ['by-author', 'by-keyword', 'by-title']);
    assert.deepEqual(await slugs(`${word}&field=author`), ['by-author']);
    assert.deepEqual(await slugs(`${word}none`), []);
  });
});
