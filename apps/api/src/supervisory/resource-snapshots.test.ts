/**
 * Pins the exact snapshots stored with every approval. `hasCurrentApproval` compares stored snapshots with new
 * ones before publishing, so any difference here would silently make every existing approval stale.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { ReviewResourceType } from '@prisma/client';
import { SupervisoryService } from './supervisory.service';

const DATE = new Date('2026-03-01T00:00:00.000Z');
const ISO = '2026-03-01T00:00:00.000Z';

const volume = {
  id: 'v1',
  journalId: 'j1',
  volumeNumber: 7,
  publicationYear: 2026,
  title: null as string | null,
  description: 'About',
  status: 'DRAFT',
  startDate: DATE,
  endDate: null,
  coverImageId: 'cover',
  _count: { issues: 2, articles: 5 },
};

const issue = {
  id: 'i1',
  journalId: 'j1',
  issueNumber: 3,
  title: 'Agents',
  slug: 'agents',
  publicationYear: 2026,
  publicationDate: DATE,
  description: null,
  editorialNote: 'Note',
  isSpecialIssue: true,
  issueDoi: '10.1/x',
  status: 'DRAFT',
  coverImageId: null,
  volume: { volumeNumber: 7, publicationYear: 2026 },
  _count: { issueArticles: 1 },
  issueArticles: [
    {
      article: {
        id: 'a1',
        title: 'Paper',
        abstract: 'Text',
        keywords: ['k'],
        doi: null,
        articleAuthors: [{ author: { fullName: 'Ada' } }],
        articleFiles: [{ mediaFileId: 'm1' }],
      },
    },
  ],
};

const article = {
  id: 'a1',
  journalId: 'j1',
  title: 'Paper',
  subtitle: 'Sub',
  articleType: 'ORIGINAL_RESEARCH',
  abstract: 'Text',
  keywords: ['k'],
  doi: null,
  pageRange: '1-9',
  publicationYear: 2026,
  publicationDate: null,
  status: 'DRAFT',
  editorialStatus: 'DRAFT',
  volume: { volumeNumber: 7 },
  primaryIssue: { issueNumber: 3, title: 'Agents' },
  articleAuthors: [
    { affiliationSnap: 'Old Lab', author: { fullName: 'Ada', affiliation: 'Lab', country: 'IN' } },
    { affiliationSnap: null, author: { fullName: 'Bo', affiliation: null, country: null } },
  ],
  articleFiles: [{ role: 'MAIN_PDF', label: null, version: 2, mediaFileId: 'm1' }],
  references: [{ citationText: 'Ref 1' }],
  slug: 'paper',
  subjectCategory: 'AI',
  license: 'CC BY',
  copyrightStatement: 'c',
  fundingStatement: 'f',
  conflictOfInterest: 'none',
  acknowledgements: 'ack',
  authorContributions: 'both',
  dataAvailability: 'open',
  ethicsStatement: 'e',
  aiDisclosure: 'ai',
};

function snapshotOf(resourceType: ReviewResourceType, row: object) {
  const table = { findUnique: async () => row };
  const prisma = { volume: table, issue: table, article: table };
  const service = new SupervisoryService(prisma as never, {} as never, {} as never, {} as never);
  return service.fetchResourceSnapshot(resourceType, 'id');
}

test('volume snapshots keep their exact shape', async () => {
  assert.deepEqual(await snapshotOf('VOLUME', volume), {
    journalId: 'j1',
    title: 'Volume 7 (2026)',
    snapshot: {
      volumeNumber: 7,
      publicationYear: 2026,
      title: null,
      description: 'About',
      status: 'DRAFT',
      startDate: ISO,
      endDate: null,
      coverImageId: 'cover',
      issueCount: 2,
      articleCount: 5,
    },
  });
  assert.equal((await snapshotOf('VOLUME', { ...volume, title: 'Named' })).title, 'Volume 7: Named');
});

test('issue snapshots keep their exact shape, including article fingerprints', async () => {
  assert.deepEqual(await snapshotOf('ISSUE', issue), {
    journalId: 'j1',
    title: 'Vol. 7, No. 3: Agents',
    snapshot: {
      issueNumber: 3,
      volumeNumber: 7,
      title: 'Agents',
      slug: 'agents',
      publicationYear: 2026,
      publicationDate: ISO,
      description: null,
      editorialNote: 'Note',
      isSpecialIssue: true,
      issueDoi: '10.1/x',
      status: 'DRAFT',
      coverImageId: null,
      articleCount: 1,
      articles: ['Paper [84f4a2f10da7]'],
    },
  });
});

test('article snapshots keep their exact shape', async () => {
  assert.deepEqual(await snapshotOf('ARTICLE', article), {
    journalId: 'j1',
    title: 'Paper',
    snapshot: {
      title: 'Paper',
      subtitle: 'Sub',
      articleType: 'ORIGINAL_RESEARCH',
      abstract: 'Text',
      keywords: ['k'],
      doi: null,
      pageRange: '1-9',
      publicationYear: 2026,
      publicationDate: null,
      status: 'DRAFT',
      editorialStatus: 'DRAFT',
      volumeNumber: 7,
      issueNumber: 3,
      authors: ['Ada (Lab)', 'Bo'],
      files: ['MAIN_PDF v2'],
      fileIds: ['MAIN_PDF:m1'],
      authorAffiliations: ['Old Lab', null],
      references: ['Ref 1'],
      slug: 'paper',
      subjectCategory: 'AI',
      license: 'CC BY',
      copyrightStatement: 'c',
      fundingStatement: 'f',
      conflictOfInterest: 'none',
      acknowledgements: 'ack',
      authorContributions: 'both',
      dataAvailability: 'open',
      ethicsStatement: 'e',
      aiDisclosure: 'ai',
    },
  });
});

test('records without a journal cannot be reviewed', async () => {
  await assert.rejects(snapshotOf('VOLUME', { ...volume, journalId: null }), /not linked to a journal/);
  await assert.rejects(snapshotOf('ISSUE', { ...issue, journalId: null }), /not linked to a journal/);
  await assert.rejects(snapshotOf('ARTICLE', { ...article, journalId: null }), /not linked to a journal/);
});
