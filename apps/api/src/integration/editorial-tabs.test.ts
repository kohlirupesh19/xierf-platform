import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { startHarness, type Harness } from './harness';

/** What each tab of the editorial dashboard loads. */
const TAB_REQUESTS: Record<string, (journalId: string) => string> = {
  'my-work': (id) => `/editorial/manuscripts?journalId=${id}`,
  pages: (id) => `/admin/journals/${id}/pages`,
  navigation: (id) => `/admin/journals/${id}/navigation`,
  profile: (id) => `/editorial/journals/${id}/operational-profile`,
  reviewers: (id) => `/editorial/reviewers/pool?journalId=${id}`,
  feedback: (id) => `/supervisory/feedback?journalId=${id}`,
  analytics: (id) => `/journals/${id}/analytics`,
};

/** Keep in step with EXPECTED in apps/admin/src/lib/editorial-tabs.test.ts. */
const READABLE: Record<string, string[]> = {
  CHIEF_EDITOR: Object.keys(TAB_REQUESTS),
  // Editors look for reviewers from a paper, so the API answers them although they have no Reviewers tab.
  MANAGING_EDITOR: ['my-work', 'pages', 'navigation', 'reviewers', 'feedback'],
  EDITOR: ['my-work', 'reviewers', 'feedback'],
  EDITORIAL_BOARD: ['my-work', 'feedback'],
};

const skip = process.env.TEST_DATABASE_URL ? false : 'TEST_DATABASE_URL is not set';

describe('editorial dashboard tabs', { skip }, () => {
  let h: Harness;
  let journal: { id: string };

  before(async () => {
    h = await startHarness(randomBytes(4).toString('hex'));
    journal = await h.createJournal('TAB');
  });
  after(() => h?.close());

  const readable = async (client: Awaited<ReturnType<Harness['signIn']>>) => {
    const statuses = await Promise.all(
      Object.entries(TAB_REQUESTS).map(async ([tab, url]) => [tab, (await client.call('GET', url(journal.id))).status] as const),
    );
    for (const [tab, status] of statuses) assert.ok([200, 403].includes(status), `${tab}: ${status}`);
    return statuses.filter(([, status]) => status === 200).map(([tab]) => tab);
  };

  for (const [role, tabs] of Object.entries(READABLE)) {
    test(`${role} can load exactly the tabs the dashboard shows`, async () => {
      const client = await h.signIn(`tab-${role.toLowerCase().replaceAll('_', '-')}`, role, { [journal.id]: role });
      assert.deepEqual(await readable(client), tabs);
      const isChief = role === 'CHIEF_EDITOR';
      const email = `invited-${client.id}@example.org`;
      const invite = await client.call('POST', '/editorial/invitations', { email, fullName: 'New Reviewer', roleName: 'REVIEWER', journalId: journal.id });
      assert.equal(invite.status, isChief ? 201 : 403, 'Team and Reviewers tabs');

      const colleague = await h.signIn(`tab-of-${client.id.slice(0, 8)}`, 'EDITORIAL_BOARD', { [journal.id]: 'EDITORIAL_BOARD' });
      const tasks = await client.call('GET', `/editorial/journals/${journal.id}/tasks?scope=board`);
      const listed = tasks.body.workload.some((member: { userId: string }) => member.userId === colleague.id);
      assert.equal(listed, isChief, 'only the Tasks tab of a Chief Editor has somebody to assign work to');
    });
  }

  test('an open task gives a Board member the tab it needs, on that journal only', async () => {
    const other = await h.createJournal('TAO');
    const board = await h.signIn('tab-task', 'EDITORIAL_BOARD', { [journal.id]: 'EDITORIAL_BOARD', [other.id]: 'EDITORIAL_BOARD' });
    const task = await h.prisma.editorialTask.create({
      data: { journalId: journal.id, assignedToId: board.id, taskType: 'CONTENT_PAGE', title: 'Update a page' },
    });
    assert.deepEqual(await readable(board), ['my-work', 'pages', 'navigation', 'feedback']);
    assert.equal((await board.call('GET', TAB_REQUESTS.pages(other.id))).status, 403);
    await h.prisma.editorialTask.update({ where: { id: task.id }, data: { status: 'DONE' } });
    assert.deepEqual(await readable(board), ['my-work', 'feedback']);
  });

  test('a new task links to the work tab', async () => {
    const chief = await h.signIn('tab-link-chief', 'CHIEF_EDITOR', { [journal.id]: 'CHIEF_EDITOR' });
    const board = await h.signIn('tab-link-board', 'EDITORIAL_BOARD', { [journal.id]: 'EDITORIAL_BOARD' });
    const created = await chief.call('POST', `/editorial/journals/${journal.id}/tasks`, { assignedToId: board.id, title: 'Check the policy' });
    assert.equal(created.status, 201);
    const note = await h.prisma.inAppNotification.findFirstOrThrow({ where: { userId: board.id } });
    assert.equal(note.linkUrl, '/editorial?tab=my-work');
  });
});
