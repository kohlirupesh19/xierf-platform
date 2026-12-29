import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '@ijfma/shared-types';
import {
  CurrentAdmin,
  RequirePermissions,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { PreviewTokenService } from '../common/preview-token.service';
import { AuditService } from '../audit/audit.module';
import { PrismaService } from '../prisma/prisma.module';
import { JOURNAL_SCOPES, assertJournalScope } from '../common/journal-scope';
import { isGlobalPublisherManager } from '../auth/guards';
import { RevalidationService } from '../revalidation/revalidation.module';

const previewRequestSchema = z.object({
  kind: z.enum(['issue', 'article']),
  id: z.string().uuid(),
});

/** Revalidation history and full-site refreshes cover every journal, so they are publisher-level actions. */
function assertPublisherManager(actor: RequestAdminContext): void {
  if (!isGlobalPublisherManager(actor)) {
    throw new ForbiddenException('Website synchronisation is managed by publisher administrators.');
  }
}

@Controller('admin')
export class SyncController {
  constructor(
    private readonly revalidation: RevalidationService,
    private readonly previewTokens: PreviewTokenService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  @Get('sync/status')
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  getSyncStatus(@CurrentAdmin() actor: RequestAdminContext) {
    assertPublisherManager(actor);
    return this.revalidation.getStatus();
  }

  @Post('sync/revalidate')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async triggerFullRevalidation(
    @CurrentAdmin() actor: RequestAdminContext,
    @Req() req: Request,
  ) {
    assertPublisherManager(actor);
    const ok = await this.revalidation.revalidatePaths(
      [
        '/',
        '/journals',
        '/journals/compare',
        '/calls-for-papers',
        '/news',
        '/blogs',
        '/about',
        '/aim-and-scope',
        '/journal-information',
        '/editorial-team',
        '/current-issue',
        '/archives',
        '/special-issues',
        '/articles',
        '/author-guidelines',
        '/manuscript-preparation',
        '/submission',
        '/apc',
        '/contact',
      ],
      ['publisher', 'journals', 'calls', 'special-issues', 'journal-settings', 'issues', 'articles', 'editorial', 'pages', 'announcements', 'blogs'],
      'sync.manual_full',
    );
    await this.audit.log({
      actorId: actor.id,
      actorEmail: actor.email,
      action: 'sync.manual_triggered',
      resourceType: 'revalidation',
      outcome: ok ? 'SUCCESS' : 'FAILURE',
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    return { ok };
  }

  @Post('sync/retry/:eventId')
  @RequirePermissions(PERMISSIONS.ISSUES_PUBLISH)
  async retrySync(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    assertPublisherManager(actor);
    const result = await this.revalidation.retryEvent(eventId);
    if (!result.found) throw new NotFoundException('Sync event not found in recent queue');
    return result;
  }

  @Post('preview-token')
  async createPreviewToken(
    @Body(new ZodValidationPipe(previewRequestSchema))
    body: { kind: 'issue' | 'article'; id: string },
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isSuper = actor.roles.includes('SUPER_ADMIN');
    if (body.kind === 'issue') {
      if (!isSuper && !actor.permissions.includes(PERMISSIONS.ISSUES_MANAGE)) {
        throw new ForbiddenException('Missing issues.manage permission');
      }
      const issue = await this.prisma.issue.findUnique({ where: { id: body.id }, select: { journalId: true } });
      if (!issue) throw new NotFoundException('Issue not found');
      assertJournalScope(actor, issue.journalId, JOURNAL_SCOPES.VOLUMES_ISSUES);
    } else if (body.kind === 'article') {
      if (!isSuper && !actor.permissions.includes(PERMISSIONS.ARTICLES_MANAGE)) {
        throw new ForbiddenException('Missing articles.manage permission');
      }
      const article = await this.prisma.article.findFirst({
        where: { id: body.id, deletedAt: null },
        select: { journalId: true },
      });
      if (!article) throw new NotFoundException('Article not found');
      assertJournalScope(actor, article.journalId, JOURNAL_SCOPES.ARTICLES);
    } else {
      throw new BadRequestException('Invalid preview kind');
    }

    return this.previewTokens.signToken(body.kind, body.id, 900);
  }
}
