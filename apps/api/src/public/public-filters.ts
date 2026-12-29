import type { Prisma } from '@prisma/client';

/** The only journals the public website may reveal anything about. */
export const PUBLIC_JOURNAL_WHERE = {
  status: 'ACTIVE',
  isPublic: true,
  deletedAt: null,
} satisfies Prisma.JournalWhereInput;

/**
 * Records created before the platform had multiple journals have no journal and stay public;
 * everything else follows its journal's visibility.
 */
const ON_PUBLIC_JOURNAL = [{ journalId: null }, { journal: PUBLIC_JOURNAL_WHERE }];

/** Retracted articles stay readable, with their notice, as scholarly practice requires. */
export const PUBLIC_ARTICLE_WHERE = {
  status: { in: ['PUBLISHED', 'RETRACTED'] },
  deletedAt: null,
  AND: [{ OR: ON_PUBLIC_JOURNAL }],
} satisfies Prisma.ArticleWhereInput;

export const PUBLIC_ISSUE_WHERE = {
  status: 'PUBLISHED',
  AND: [{ OR: ON_PUBLIC_JOURNAL }],
} satisfies Prisma.IssueWhereInput;

/** A member is public once published directly, or while serving on a public journal's published board. */
export const PUBLIC_BOARD_MEMBER_WHERE = {
  isActive: true,
  deletedAt: null,
  OR: [
    { isPublished: true },
    { assignments: { some: { isActive: true, isPublished: true, journal: PUBLIC_JOURNAL_WHERE } } },
  ],
} satisfies Prisma.EditorialBoardMemberWhereInput;

/** Announcements and calls may be platform-wide (no journal) or belong to a public journal. */
export const ON_PUBLIC_JOURNAL_OR_PLATFORM = { OR: ON_PUBLIC_JOURNAL };

/** Selects exactly the journal fields that citations, metadata and breadcrumbs need. */
export const JOURNAL_REF_SELECT = {
  id: true,
  slug: true,
  name: true,
  acronym: true,
  standardAbbreviation: true,
  issnPrint: true,
  issnOnline: true,
  googleFormUrl: true,
  licenseName: true,
  licenseUrl: true,
  copyrightPolicy: true,
} satisfies Prisma.JournalSelect;
