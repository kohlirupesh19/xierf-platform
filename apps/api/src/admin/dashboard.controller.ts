import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.module';

@Controller('admin/dashboard')
export class DashboardController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('overview')
  async getOverview() {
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
      this.prisma.issue.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.issue.count({ where: { status: { in: ['DRAFT', 'SCHEDULED'] } } }),
      this.prisma.article.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.article.count({
        where: { status: { in: ['DRAFT', 'UNDER_PREPARATION', 'READY_FOR_PUBLICATION'] } },
      }),
      this.prisma.editorialBoardMember.count({ where: { isActive: true } }),
      this.prisma.announcement.count({
        where: {
          isPublished: true,
          OR: [{ startsAt: null }, { startsAt: { lte: now } }],
          AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gte: now } }] }],
        },
      }),
      this.prisma.issue.findFirst({
        where: { status: 'PUBLISHED' },
        orderBy: [{ publicationDate: 'desc' }, { publishedAt: 'desc' }],
        select: { publicationDate: true, publishedAt: true, title: true, issueNumber: true },
      }),
      this.prisma.article.findMany({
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
      this.prisma.auditLog.findMany({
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
      }),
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
