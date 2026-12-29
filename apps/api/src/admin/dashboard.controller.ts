import { Controller, ForbiddenException, Get } from '@nestjs/common';
import { PERMISSIONS } from '@ijfma/shared-types';
import { CurrentAdmin, type RequestAdminContext } from '../common/decorators';
import { JOURNAL_SCOPES, accessibleJournalIds } from '../common/journal-scope';
import { PrismaService } from '../prisma/prisma.module';

@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async getOverview(@CurrentAdmin() actor: RequestAdminContext) {
    const canReadAudit = actor.roles.includes('SUPER_ADMIN') || actor.permissions.includes(PERMISSIONS.AUDIT_READ);
    const journalIds = canReadAudit ? null : accessibleJournalIds(actor, JOURNAL_SCOPES.DASHBOARD);
    if (journalIds?.length === 0) {
      throw new ForbiddenException('The publishing dashboard is restricted to editorial and publisher staff.');
    }
    const scope = journalIds === null ? {} : { journalId: { in: journalIds } };
    const now = new Date();
    const [
      publishedIssues,
      draftIssues,
      publishedArticles,
      draftArticles,
      editorialMembers,
      activeAnnouncements,
      latestIssue,
      recentArticles,
      recentIssues,
      recentActivity,
    ] = await Promise.all([
      this.prisma.issue.count({ where: { ...scope, status: 'PUBLISHED' } }),
      this.prisma.issue.count({ where: { ...scope, status: { in: ['DRAFT', 'SCHEDULED'] } } }),
      this.prisma.article.count({ where: { ...scope, status: 'PUBLISHED', deletedAt: null } }),
      this.prisma.article.count({
        where: {
          ...scope,
          status: { in: ['DRAFT', 'UNDER_PREPARATION', 'READY_FOR_PUBLICATION'] },
          deletedAt: null,
        },
      }),
      this.prisma.editorialBoardMember.count({
        where: {
          isActive: true,
          deletedAt: null,
          ...(journalIds === null ? {} : { assignments: { some: { ...scope, isActive: true } } }),
        },
      }),
      this.prisma.announcement.count({
        where: {
          ...scope,
          isPublished: true,
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }],
        },
      }),
      this.prisma.issue.findFirst({
        where: { ...scope, status: 'PUBLISHED' },
        orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }],
        select: { publicationDate: true, publishedAt: true, title: true, issueNumber: true },
      }),
      this.prisma.article.findMany({
        where: { ...scope, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        take: 6,
        select: {
          id: true,
          title: true,
          slug: true,
          status: true,
          editorialStatus: true,
          updatedAt: true,
          primaryIssue: { select: { title: true, issueNumber: true } },
        },
      }),
      this.prisma.issue.findMany({
        where: scope,
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: {
          id: true,
          title: true,
          slug: true,
          issueNumber: true,
          publicationYear: true,
          status: true,
          publishedAt: true,
          volume: { select: { volumeNumber: true } },
          _count: { select: { issueArticles: true } },
        },
      }),
      // Audit entries carry staff emails across every journal.
      canReadAudit
        ? this.prisma.auditLog.findMany({
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: {
              id: true,
              actorEmail: true,
              action: true,
              resourceType: true,
              resourceId: true,
              outcome: true,
              createdAt: true,
            },
          })
        : [],
    ]);

    return {
      stats: {
        publishedIssues,
        draftIssues,
        publishedArticles,
        draftArticles,
        editorialMembers,
        activeAnnouncements,
        latestPublicationDate:
          latestIssue?.publicationDate?.toISOString() ??
          latestIssue?.publishedAt?.toISOString() ??
          null,
      },
      recentArticles: recentArticles.map((a) => ({
        ...a,
        updatedAt: a.updatedAt.toISOString(),
      })),
      recentIssues: recentIssues.map((i) => ({
        id: i.id,
        title: i.title,
        slug: i.slug,
        volumeNumber: i.volume.volumeNumber,
        issueNumber: i.issueNumber,
        publicationYear: i.publicationYear,
        status: i.status,
        publishedAt: i.publishedAt?.toISOString() ?? null,
        articleCount: i._count.issueArticles,
      })),
      recentActivity: recentActivity.map((log) => ({
        ...log,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  }
}
