/** Submitting and approving a whole volume over HTTP against a real PostgreSQL database; see harness.ts. */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test, { after, before, describe } from 'node:test';
import { PrismaClient, type ReviewResourceType } from '@prisma/client';
import { AuditService } from '../audit/audit.module';
import type { RequestAdminContext } from '../common/decorators';
import { MailerService } from '../mailer/mailer.module';
import type { PrismaService } from '../prisma/prisma.module';
import { VolumeBundleService } from '../supervisory/volume-bundle.service';
import { SupervisoryService } from '../supervisory/supervisory.service';
import {
  PDF,
  assertOk,
  databaseUrl,
  skipWithoutDatabase,
  startHarness,
  type Client,
  type Harness,
  type TestJournal,
} from './harness';

const run = crypto.randomBytes(4).toString('hex');
const SUBMIT = '/supervisory/publications/submit-volume';
const APPROVE = '/supervisory/publications/approve-volume';
const DECIDE = '/supervisory/publications/decide';

interface Bundle {
  volumeId: string;
  issueIds: string[];
  articles: Array<{ id: string; title: string }>;
}

describe('submitting and approving a whole volume', { skip: skipWithoutDatabase }, () => {
  let harness: Harness;
  let prisma: PrismaClient;
  let journal: TestJournal;
  let otherJournal: TestJournal;
  let superAdmin: Client;
  let chief: Client;
  let sequence = 0;

  /** A draft volume whose articles are spread over its issues; `loose` articles belong to the volume only. */
  async function createVolume(options: { journalId?: string; issues?: number; articles?: number; loose?: number } = {}): Promise<Bundle> {
    const { journalId = journal.id, issues = 2, articles = 3, loose = 0 } = options;
    sequence += 1;
    const tag = `${sequence}-${run}`;
    const volume = await prisma.volume.create({
      data: { journalId, volumeNumber: sequence, publicationYear: 2026 },
    });
    const issueIds: string[] = [];
    for (let i = 1; i <= issues; i += 1) {
      const issue = await prisma.issue.create({
        data: {
          journalId,
          volumeId: volume.id,
          issueNumber: i,
          slug: `issue-${tag}-${i}`,
          title: `Issue ${i} of ${tag}`,
          publicationYear: 2026,
          publicationDate: new Date('2026-06-01'),
        },
      });
      issueIds.push(issue.id);
    }
    const created: Bundle['articles'] = [];
    for (let i = 0; i < articles + loose; i += 1) {
      const issueId = i < articles ? issueIds[i % issueIds.length] : null;
      created.push(
        await prisma.article.create({
          data: {
            journalId,
            volumeId: volume.id,
            title: `Paper ${i} of ${tag}`,
            slug: `paper-${tag}-${i}`,
            abstract: 'An abstract that is long enough to pass the validation of the issue.',
            articleAuthors: { create: { author: { create: { fullName: `Author ${i}` } } } },
            ...(issueId ? { issueId, issueArticles: { create: { issueId, displayOrder: i } } } : {}),
          },
          select: { id: true, title: true },
        }),
      );
    }
    return { volumeId: volume.id, issueIds, articles: created };
  }

  const resourceIds = (bundle: Bundle) => [
    bundle.volumeId,
    ...bundle.issueIds,
    ...bundle.articles.map((article) => article.id),
  ];

  const latestReview = (resourceId: string) =>
    prisma.reviewRequest.findFirst({
      where: { resourceId },
      orderBy: { createdAt: 'desc' },
      include: { versions: { orderBy: { versionNumber: 'desc' } }, decisions: true },
    });

  /** Everything the review workflow stores for a volume, to prove that a refused request changed nothing. */
  async function storedState(bundle: Bundle) {
    const where = { resourceId: { in: resourceIds(bundle) } };
    const [reviews, activity] = await Promise.all([
      prisma.reviewRequest.findMany({
        where,
        orderBy: { id: 'asc' },
        include: {
          versions: { orderBy: { versionNumber: 'asc' } },
          decisions: { orderBy: { createdAt: 'asc' } },
          comments: { orderBy: { createdAt: 'asc' } },
        },
      }),
      prisma.resourceActivityEvent.count({ where }),
    ]);
    const audit = await prisma.auditLog.count({ where: { resourceId: { in: reviews.map((review) => review.id) } } });
    return { reviews, activity, audit };
  }

  const submit = (bundle: Bundle, client = chief) => client.call('POST', SUBMIT, { volumeId: bundle.volumeId });
  const approve = (bundle: Bundle, client = superAdmin) => client.call('POST', APPROVE, { volumeId: bundle.volumeId });

  async function sendBack(resourceType: ReviewResourceType, resourceId: string): Promise<void> {
    assertOk(
      await superAdmin.call('POST', DECIDE, {
        resourceType,
        resourceId,
        decision: 'REQUEST_CHANGES',
        reason: 'Please correct the abstract.',
      }),
    );
  }

  const editArticle = (id: string, abstract: string) => prisma.article.update({ where: { id }, data: { abstract } });

  /** The real service on another database client, to observe or interrupt its queries. */
  const bundleService = (client: PrismaClient) =>
    new VolumeBundleService(client as PrismaService, harness.app.get(AuditService), harness.app.get(SupervisoryService));

  const superAdminContext = () =>
    ({ id: superAdmin.id, email: superAdmin.email, fullName: 'Super', roles: ['SUPER_ADMIN'] }) as RequestAdminContext;

  before(async () => {
    harness = await startHarness(run);
    prisma = harness.prisma;
    journal = await harness.createJournal('VOL');
    otherJournal = await harness.createJournal('OTH');
    superAdmin = await harness.signIn('vol-super', 'SUPER_ADMIN');
    chief = await harness.signIn('vol-chief', 'CHIEF_EDITOR', { [journal.id]: 'CHIEF_EDITOR' });
  });

  after(() => harness?.close());

  test('approving a volume approves every issue and article, and they can then be published', async () => {
    const bundle = await createVolume({ issues: 2, articles: 3, loose: 1 });
    const publisher = await harness.signIn('vol-publisher', 'MANAGING_EDITOR', { [journal.id]: 'MANAGING_EDITOR' });
    for (const { id } of bundle.articles) {
      const file = await publisher.upload(
        `/admin/media/upload?visibility=PUBLIC&expectedKind=pdf&journalId=${journal.id}`,
        PDF,
        'paper.pdf',
      );
      assertOk(file);
      await prisma.articleFile.create({ data: { articleId: id, mediaFileId: file.body.id, role: 'MAIN_PDF' } });
    }

    const submitted = await submit(bundle);
    assertOk(submitted);
    assert.equal(submitted.body.submittedIssues, 2);
    assert.equal(submitted.body.submittedArticles, 4);
    for (const id of resourceIds(bundle)) assert.equal((await latestReview(id))?.status, 'PENDING_REVIEW');

    const approved = await approve(bundle);
    assertOk(approved);
    assert.equal(approved.body.approvedIssues, 2);
    assert.equal(approved.body.approvedArticles, 4);
    for (const id of resourceIds(bundle)) {
      const review = await latestReview(id);
      assert.equal(review?.status, 'APPROVED');
      assert.equal(review.currentDecision, 'APPROVE');
      assert.equal(review.assignedSupervisorId, superAdmin.id);
      assert.notEqual(review.decidedAt, null);
      assert.equal(review.versions[0].versionNumber, review.currentVersion);
      assert.equal(review.versions[0].isApprovedSnapshot, true);
      assert.equal(review.decisions.length, 1);
      assert.equal(review.decisions[0].versionNumber, review.currentVersion);
      assert.equal(review.decisions[0].decision, 'APPROVE');
      const where = { resourceId: review.id, action: 'supervisory.decision.approve' };
      assert.equal(await prisma.auditLog.count({ where }), 1);
      const activity = { reviewRequestId: review.id, action: 'review.approve' };
      assert.equal(await prisma.resourceActivityEvent.count({ where: activity }), 1);
    }

    for (const id of bundle.issueIds) assertOk(await publisher.call('POST', `/admin/issues/${id}/publish`, {}));
    for (const { id } of bundle.articles) assertOk(await publisher.call('POST', `/admin/articles/${id}/publish`, {}));
  });

  test('a volume that was never submitted can be approved directly', async () => {
    const bundle = await createVolume();
    assertOk(await approve(bundle));
    for (const id of resourceIds(bundle)) {
      const review = await latestReview(id);
      assert.equal(review?.status, 'APPROVED');
      assert.equal(review.versions.length, 1);
      assert.equal(review.decisions.length, 1);
    }
  });

  test('one sent-back article stops the approval, is named, and nothing changes', async () => {
    const bundle = await createVolume();
    assertOk(await submit(bundle));
    const [sentBack] = bundle.articles;
    await sendBack('ARTICLE', sentBack.id);
    const stateBefore = await storedState(bundle);

    const refused = await approve(bundle);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.deepEqual(refused.body.errors, [{ type: 'ARTICLE', id: sentBack.id, title: sentBack.title }]);
    assert.deepEqual(await storedState(bundle), stateBefore);

    // Editing it is not enough either: the editor has to send it again first.
    await editArticle(sentBack.id, 'A corrected abstract that is long enough.');
    assert.equal((await approve(bundle)).status, 409);
    assertOk(await submit(bundle));
    assertOk(await approve(bundle));
    assert.equal((await latestReview(sentBack.id))?.status, 'APPROVED');
  });

  test('a sent-back volume and issue stop the approval too', async () => {
    const bundle = await createVolume();
    assertOk(await submit(bundle));
    await sendBack('VOLUME', bundle.volumeId);
    await sendBack('ISSUE', bundle.issueIds[1]);
    const refused = await approve(bundle);
    assert.equal(refused.status, 409);
    assert.deepEqual(
      refused.body.errors.map(({ type, id }: { type: string; id: string }) => ({ type, id })),
      [
        { type: 'VOLUME', id: bundle.volumeId },
        { type: 'ISSUE', id: bundle.issueIds[1] },
      ],
    );
  });

  test('a sent-back item cannot be approved on its own until it is submitted again', async () => {
    const bundle = await createVolume();
    const targets = [
      { resourceType: 'VOLUME', resourceId: bundle.volumeId },
      { resourceType: 'ISSUE', resourceId: bundle.issueIds[0] },
      { resourceType: 'ARTICLE', resourceId: bundle.articles[0].id },
    ] as const;
    const decide = (target: object, decision: string) =>
      superAdmin.call('POST', DECIDE, { ...target, decision, reason: 'Please correct the abstract.' });
    for (const target of targets) assertOk(await decide(target, 'REQUEST_CHANGES'));
    const stateBefore = await storedState(bundle);

    for (const target of targets) {
      const refused = await decide(target, 'APPROVE');
      assert.equal(refused.status, 409, JSON.stringify(refused.body));
      assert.match(refused.body.message, /sent back for changes/);
    }
    assert.deepEqual(await storedState(bundle), stateBefore);

    // The publisher can still add to the request, and approve once the editor has answered it.
    for (const target of targets) {
      assertOk(await decide(target, 'REQUEST_CHANGES'));
      const review = await latestReview(target.resourceId);
      const answer = { changeSummary: 'Corrected as requested.' };
      assertOk(await chief.call('POST', `/supervisory/reviews/${review?.id}/submit-changes`, answer));
      assertOk(await decide(target, 'APPROVE'));
      assert.equal((await latestReview(target.resourceId))?.status, 'APPROVED');
    }
  });

  test('a failure in the middle leaves every item as it was', async () => {
    const bundle = await createVolume();
    const { title } = bundle.articles[1];
    const stateBefore = await storedState(bundle);
    // The database itself refuses to store the review of the second article.
    await prisma.$executeRawUnsafe(`
      CREATE FUNCTION fail_${run}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.snapshot_json->>'title' = '${title}' THEN RAISE EXCEPTION 'forced failure'; END IF;
        RETURN NEW;
      END $$`);
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER fail_${run} BEFORE INSERT ON review_request_versions FOR EACH ROW EXECUTE FUNCTION fail_${run}()`,
    );
    try {
      assert.equal((await submit(bundle)).status, 500);
      assert.deepEqual(await storedState(bundle), stateBefore);
      assert.equal((await approve(bundle)).status, 500);
      assert.deepEqual(await storedState(bundle), stateBefore);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER fail_${run} ON review_request_versions`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION fail_${run}()`);
    }
    assertOk(await approve(bundle));
  });

  test('an unchanged sent-back article cannot be submitted again, a corrected one can', async () => {
    const bundle = await createVolume();
    assertOk(await submit(bundle));
    const [sentBack] = bundle.articles;
    await sendBack('ARTICLE', sentBack.id);
    const stateBefore = await storedState(bundle);

    const refused = await submit(bundle);
    assert.equal(refused.status, 409, JSON.stringify(refused.body));
    assert.deepEqual(refused.body.errors, [{ type: 'ARTICLE', id: sentBack.id, title: sentBack.title }]);
    assert.deepEqual(await storedState(bundle), stateBefore);

    await editArticle(sentBack.id, 'A corrected abstract that is long enough.');
    assertOk(await submit(bundle));
    const review = await latestReview(sentBack.id);
    assert.equal(review?.status, 'RESUBMITTED');
    assert.deepEqual(review.versions[0].changedFields, ['abstract']);
    assert.notEqual(review.versions[0].previousSnapshotJson, null);
  });

  test('a sent-back article that was resubmitted on its own does not stop the volume', async () => {
    const bundle = await createVolume();
    const [sentBack] = bundle.articles;
    await sendBack('ARTICLE', sentBack.id);
    const review = await latestReview(sentBack.id);
    assertOk(
      await chief.call('POST', `/supervisory/reviews/${review?.id}/submit-changes`, {
        changeSummary: 'Corrected the cover letter, which is not part of the record.',
      }),
    );
    assertOk(await submit(bundle));
    assertOk(await approve(bundle));
    assert.equal((await latestReview(sentBack.id))?.status, 'APPROVED');
  });

  test('approved and unchanged items are left alone', async () => {
    const bundle = await createVolume();
    assertOk(await approve(bundle));
    const stateBefore = await storedState(bundle);

    const again = await approve(bundle);
    assertOk(again);
    assert.equal(again.body.approvedArticles, 0);
    assert.equal(again.body.alreadyApproved, 6);
    assert.deepEqual(await storedState(bundle), stateBefore);

    // Submitting must not withdraw an approval that is still good.
    const resubmitted = await submit(bundle);
    assertOk(resubmitted);
    assert.equal(resubmitted.body.submittedArticles, 0);
    assert.equal(resubmitted.body.alreadyApproved, 6);
    assert.deepEqual(await storedState(bundle), stateBefore);
  });

  test('editing an article after approval makes only its own approval and its issue stale', async () => {
    const bundle = await createVolume({ issues: 2, articles: 2 });
    assertOk(await approve(bundle));
    const [edited, untouched] = bundle.articles;
    await editArticle(edited.id, 'Rewritten after approval, long enough to be valid.');

    const publisher = await harness.signIn('vol-stale', 'MANAGING_EDITOR', { [journal.id]: 'MANAGING_EDITOR' });
    const refused = await publisher.call('POST', `/admin/articles/${edited.id}/publish`, {});
    assert.equal(refused.status, 409);
    assert.match(refused.body.message, /changed after it was approved \(abstract\)/);

    const again = await approve(bundle);
    assertOk(again);
    assert.equal(again.body.approvedArticles, 1);
    assert.equal(again.body.approvedIssues, 1);
    assert.equal(again.body.alreadyApproved, 3);
    assert.equal((await latestReview(edited.id))?.status, 'APPROVED');
    assert.equal((await latestReview(untouched.id))?.versions.length, 1);
  });

  test('submitting an article that changed after approval opens a new review', async () => {
    const bundle = await createVolume({ issues: 1, articles: 2 });
    assertOk(await approve(bundle));
    const [edited] = bundle.articles;
    const first = await latestReview(edited.id);
    await editArticle(edited.id, 'Rewritten after approval, long enough to be valid.');
    const submitted = await submit(bundle);
    assertOk(submitted);
    assert.equal(submitted.body.submittedArticles, 1);
    const second = await latestReview(edited.id);
    assert.notEqual(second?.id, first?.id);
    assert.equal(second?.status, 'PENDING_REVIEW');
    assert.deepEqual(second.versions[0].changedFields, ['abstract']);
    const old = await prisma.reviewRequest.findUniqueOrThrow({ where: { id: first?.id } });
    assert.equal(old.status, 'SUPERSEDED');
  });

  test('everybody gets one email and one notification for the whole volume', async (t) => {
    const own = await harness.createJournal('MAI');
    const editors = [
      await harness.signIn('mail-chief', 'CHIEF_EDITOR', { [own.id]: 'CHIEF_EDITOR' }),
      await harness.signIn('mail-editor', 'EDITOR', { [own.id]: 'EDITOR' }),
    ];
    const bundle = await createVolume({ journalId: own.id, issues: 2, articles: 5 });
    const mails: Array<{ to: string; text: string }> = [];
    const mailer = harness.app.get(MailerService);
    t.mock.method(mailer, 'isConfigured', () => true);
    t.mock.method(mailer, 'sendSupervisoryUpdate', async (to: string, params: object) => {
      mails.push({ to, text: JSON.stringify(params) });
      return { sent: true };
    });
    const notifications = (userId: string) =>
      prisma.inAppNotification.findMany({ where: { userId, journalId: own.id }, orderBy: { createdAt: 'asc' } });

    assertOk(await submit(bundle, editors[0]));
    assert.equal(mails.filter((mail) => mail.to === superAdmin.email).length, 1);
    assert.equal((await notifications(superAdmin.id)).length, 1);
    assert.equal(mails.some((mail) => editors.some((editor) => editor.email === mail.to)), false);
    mails.length = 0;

    assertOk(await approve(bundle));
    assert.deepEqual(mails.map((mail) => mail.to).sort(), editors.map((editor) => editor.email).sort());
    for (const mail of mails) assert.match(mail.text, /2 issues and 5 articles/);
    for (const editor of editors) {
      const received = await notifications(editor.id);
      assert.equal(received.length, 1);
      assert.match(received[0].message, /2 issues and 5 articles/);
    }
    mails.length = 0;

    // Nothing new was decided, so there is nothing to tell.
    assertOk(await approve(bundle));
    assert.equal(mails.length, 0);
  });

  test('a refused volume sends no email or notification', async (t) => {
    const bundle = await createVolume();
    await sendBack('ARTICLE', bundle.articles[0].id);
    const mailer = harness.app.get(MailerService);
    t.mock.method(mailer, 'isConfigured', () => true);
    const send = t.mock.method(mailer, 'sendSupervisoryUpdate', async () => ({ sent: true }));
    const count = () => prisma.inAppNotification.count({ where: { journalId: journal.id } });
    const countBefore = await count();
    assert.equal((await approve(bundle)).status, 409);
    assert.equal((await submit(bundle)).status, 409);
    assert.equal(send.mock.callCount(), 0);
    assert.equal(await count(), countBefore);
  });

  test('only a Super Admin approves, and only the journal’s own editors submit', async () => {
    const bundle = await createVolume();
    const foreign = await createVolume({ journalId: otherJournal.id });
    assert.equal((await approve(bundle, chief)).status, 403);
    assert.equal((await submit(foreign, chief)).status, 403);
    assert.equal((await storedState(bundle)).reviews.length, 0);
    assert.equal((await storedState(foreign)).reviews.length, 0);
    const missing = { volumeId: crypto.randomUUID() };
    assert.equal((await chief.call('POST', SUBMIT, missing)).status, 404);
    assert.equal((await superAdmin.call('POST', APPROVE, missing)).status, 404);
  });

  test('an article of another journal cannot be pulled in through an issue', async () => {
    const bundle = await createVolume();
    const foreign = await prisma.article.create({
      data: { journalId: otherJournal.id, title: `Foreign ${run}`, slug: `foreign-vol-${run}`, abstract: 'x' },
    });
    await prisma.issueArticle.create({ data: { issueId: bundle.issueIds[0], articleId: foreign.id } });
    for (const refused of [await submit(bundle), await approve(bundle)]) {
      assert.equal(refused.status, 409);
      assert.deepEqual(refused.body.errors, [{ type: 'ARTICLE', id: foreign.id, title: foreign.title }]);
    }
    assert.equal((await storedState(bundle)).reviews.length, 0);
    assert.equal(await latestReview(foreign.id), null);
  });

  test('two approvals at the same time decide every item once', async () => {
    for (const submittedFirst of [true, false]) {
      const bundle = await createVolume({ issues: 2, articles: 6 });
      if (submittedFirst) assertOk(await submit(bundle));
      const answers = await Promise.all([approve(bundle), approve(bundle)]);
      const winners = answers.filter((answer) => answer.body.approvedArticles === 6);
      assert.equal(winners.length, 1, JSON.stringify(answers.map((answer) => answer.body)));
      const loser = answers.find((answer) => answer !== winners[0]);
      assert.equal(loser?.status === 409 || loser?.body.approvedArticles === 0, true, JSON.stringify(loser?.body));
      const { reviews } = await storedState(bundle);
      assert.equal(reviews.length, resourceIds(bundle).length);
      for (const review of reviews) {
        assert.equal(review.status, 'APPROVED');
        assert.equal(review.decisions.length, 1);
      }
    }
  });

  test('an approved item that is sent back while the volume is being approved stops it', async () => {
    const bundle = await createVolume();
    assertOk(await approve(bundle));
    const [sentBack, edited] = bundle.articles;
    await editArticle(edited.id, 'Rewritten after approval, long enough to be valid.');

    // Another Super Admin acts after the items were read and before anything is stored.
    const interrupted = new Proxy(prisma, {
      get: (client, key) =>
        key === '$transaction'
          ? async (...args: Parameters<PrismaClient['$transaction']>) => {
              await sendBack('ARTICLE', sentBack.id);
              return client.$transaction(...args);
            }
          : Reflect.get(client, key),
    });
    await assert.rejects(bundleService(interrupted).approve(superAdminContext(), bundle.volumeId), /updated by someone else/);
    assert.equal((await latestReview(sentBack.id))?.status, 'CHANGES_REQUESTED');
    assert.equal((await latestReview(edited.id))?.versions.length, 1);
  });

  test('a deleted article neither blocks the volume nor gets approved', async () => {
    const bundle = await createVolume();
    const [deleted] = bundle.articles;
    await sendBack('ARTICLE', deleted.id);
    await prisma.article.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    const submitted = await submit(bundle);
    assertOk(submitted);
    assert.equal(submitted.body.submittedArticles, 2);
    const approved = await approve(bundle);
    assertOk(approved);
    assert.equal(approved.body.approvedArticles, 2);
    assert.equal((await latestReview(deleted.id))?.status, 'CHANGES_REQUESTED');
  });

  test('the number of queries does not grow with the number of articles', async () => {
    const counting = new PrismaClient({ datasourceUrl: databaseUrl, log: [{ emit: 'event', level: 'query' }] });
    let queries = 0;
    counting.$on('query', () => {
      queries += 1;
    });
    try {
      const service = bundleService(counting);
      const actor = superAdminContext();
      const measure = async (articles: number) => {
        const bundle = await createVolume({ issues: 2, articles });
        const counts: number[] = [];
        for (const step of [() => service.submit(actor, bundle.volumeId), () => service.approve(actor, bundle.volumeId)]) {
          queries = 0;
          await step();
          counts.push(queries);
        }
        return counts;
      };
      const small = await measure(2);
      assert.equal(small.every((count) => count > 0), true);
      assert.deepEqual(await measure(40), small);
    } finally {
      await counting.$disconnect();
    }
  });

  test('a renamed article is stored under its new title', async () => {
    const bundle = await createVolume();
    assertOk(await submit(bundle));
    const [renamed] = bundle.articles;
    await prisma.article.update({ where: { id: renamed.id }, data: { title: 'A new "title" \\ with, symbols' } });
    assertOk(await approve(bundle));
    assert.equal((await latestReview(renamed.id))?.resourceTitle, 'A new "title" \\ with, symbols');
  });
});
