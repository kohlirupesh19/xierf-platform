import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import { CurrentAdmin, type RequestAdminContext } from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { PrismaService } from '../prisma/prisma.module';
import { optionalDateStringSchema, optionalSafeInternalPathSchema } from '@ijfma/validation';
import { hasJournalRole } from '../auth/guards';

const TASK_CREATOR_ROLES = ['CHIEF_EDITOR', 'MANAGING_EDITOR', 'JOURNAL_ADMIN'];
const TASK_MANAGER_ROLES = ['CHIEF_EDITOR'];
const TASK_OVERVIEW_ROLES = ['CHIEF_EDITOR', 'JOURNAL_ADMIN'];

const TASK_TYPES = [
  'CONTENT_PAGE',
  'JOURNAL_POLICY',
  'JOURNAL_MENU',
  'JOURNAL_INFO',
  'VOLUME_ISSUE',
  'ARTICLE_CHECK',
  'PAPER_SCREENING',
  'REVIEWER_TASK',
  'CHANGE_REQUEST',
  'OTHER',
] as const;

const createTaskSchema = z.object({
  assignedToId: z.string().uuid(),
  taskType: z.enum(TASK_TYPES).default('CONTENT_PAGE'),
  title: z.string().trim().min(3).max(240),
  instructions: z.string().trim().max(4000).optional().nullable(),
  targetUrl: optionalSafeInternalPathSchema,
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  dueDate: optionalDateStringSchema,
});

const updateTaskSchema = z.object({
  status: z.enum(['TODO', 'IN_PROGRESS', 'DONE']).optional(),
  completionNote: z.string().trim().max(3000).optional().nullable(),
  assignedToId: z.string().uuid().optional(),
  priority: z.enum(['LOW', 'NORMAL', 'HIGH', 'URGENT']).optional(),
  // `.optional()` keeps an omitted date distinct from an explicit clear.
  dueDate: optionalDateStringSchema.optional(),
});

@Controller('editorial')
export class EditorialTasksController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('my-tasks')
  async getMyTasks(@CurrentAdmin() actor: RequestAdminContext) {
    const tasks = await this.prisma.editorialTask.findMany({
      where: { assignedToId: actor.id },
      orderBy: [{ status: 'asc' }, { dueDate: 'asc' }, { createdAt: 'desc' }],
      include: {
        journal: { select: { id: true, name: true, acronym: true } },
        assignedBy: { select: { id: true, fullName: true } },
      },
    });
    return {
      data: tasks.map((t) => ({
        ...t,
        dueDate: t.dueDate?.toISOString() ?? null,
        completedAt: t.completedAt?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
    };
  }

  @Get('journals/:journalId/tasks')
  async listJournalTasks(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Query('status') status: string | undefined,
    @Query('scope') scope: string | undefined,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const isChief = hasJournalRole(actor, journalId, TASK_OVERVIEW_ROLES);
    if (!isChief && !(actor.assignedJournalIds ?? []).includes(journalId)) {
      throw new ForbiddenException('You are not a member of this journal.');
    }

    const [allTasks, allMembers] = await Promise.all([
      this.prisma.editorialTask.findMany({
        where: {
          journalId,
          ...(isChief ? {} : { assignedToId: actor.id }),
          ...(status && ['TODO', 'IN_PROGRESS', 'DONE'].includes(status) ? { status } : {}),
        },
        orderBy: [{ createdAt: 'desc' }],
        include: {
          assignedTo: { select: { id: true, fullName: true, email: true } },
          assignedBy: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.userJournalAssignment.findMany({
        where: {
          journalId,
          isActive: true,
          status: 'ACTIVE',
        },
        include: {
          user: { select: { id: true, fullName: true, email: true } },
          role: { select: { name: true } },
        },
      }),
    ]);

    const roleByUserId = new Map<string, string>();
    for (const m of allMembers) {
      roleByUserId.set(m.userId, m.role?.name ?? 'EDITORIAL_BOARD');
    }

    const filteredMembers = allMembers.filter((m) => {
      const rName = m.role?.name ?? '';
      if (scope === 'reviewer') return rName === 'REVIEWER';
      return ['EDITORIAL_BOARD', 'EDITOR', 'MANAGING_EDITOR', 'CHIEF_EDITOR'].includes(rName);
    });

    const filteredTasks = allTasks.filter((t) => {
      const rName = roleByUserId.get(t.assignedToId) ?? '';
      if (scope === 'reviewer') return rName === 'REVIEWER';
      if (scope === 'board') return rName !== 'REVIEWER';
      return true;
    });

    const workloadMap = new Map<string, { todo: number; inProgress: number; done: number }>();
    for (const t of allTasks) {
      const cur = workloadMap.get(t.assignedToId) ?? { todo: 0, inProgress: 0, done: 0 };
      if (t.status === 'TODO') cur.todo += 1;
      else if (t.status === 'IN_PROGRESS') cur.inProgress += 1;
      else if (t.status === 'DONE') cur.done += 1;
      workloadMap.set(t.assignedToId, cur);
    }

    // Reviewer names and addresses are confidential to journal management.
    const visibleMembers = isChief ? filteredMembers : filteredMembers.filter((m) => m.userId === actor.id);
    const memberWorkload = visibleMembers.map((m) => ({
      userId: m.userId,
      fullName: m.user.fullName,
      email: m.user.email,
      roleName: m.role?.name ?? 'EDITORIAL_BOARD',
      ...(workloadMap.get(m.userId) ?? { todo: 0, inProgress: 0, done: 0 }),
    }));

    return {
      data: filteredTasks.map((t) => ({
        ...t,
        dueDate: t.dueDate?.toISOString() ?? null,
        completedAt: t.completedAt?.toISOString() ?? null,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      })),
      workload: memberWorkload,
    };
  }

  private findActiveMember(journalId: string, userId: string) {
    return this.prisma.userJournalAssignment.findFirst({
      where: { journalId, userId, isActive: true, status: 'ACTIVE' },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        journal: { select: { acronym: true } },
        role: { select: { name: true } },
      },
    });
  }

  @Post('journals/:journalId/tasks')
  async createTask(
    @Param('journalId', ParseUUIDPipe) journalId: string,
    @Body(new ZodValidationPipe(createTaskSchema))
    body: z.infer<typeof createTaskSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    if (!hasJournalRole(actor, journalId, TASK_CREATOR_ROLES)) {
      throw new ForbiddenException('Only the journal Chief Editor can assign work to board members.');
    }
    const assignee = await this.findActiveMember(journalId, body.assignedToId);
    if (!assignee) {
      throw new BadRequestException('Selected user is not an active member of this journal.');
    }

    const isReviewerAssignee = assignee.role?.name === 'REVIEWER';

    const created = await this.prisma.editorialTask.create({
      data: {
        journalId,
        assignedToId: body.assignedToId,
        assignedById: actor.id,
        taskType: isReviewerAssignee ? 'REVIEWER_TASK' : body.taskType,
        title: body.title,
        instructions: body.instructions ?? null,
        targetUrl: body.targetUrl ?? (isReviewerAssignee ? '/reviewer' : null),
        priority: body.priority,
        dueDate: body.dueDate ? new Date(body.dueDate) : null,
      },
      include: {
        assignedTo: { select: { id: true, fullName: true, email: true } },
        assignedBy: { select: { id: true, fullName: true } },
      },
    });

    await this.prisma.inAppNotification
      .create({
        data: {
          userId: body.assignedToId,
          journalId,
          title: `New Task (${assignee.journal.acronym})`,
          message: `${actor.fullName} assigned you: "${body.title}"`,
          linkUrl: isReviewerAssignee ? '/reviewer' : '/editorial?tab=my-work',
        },
      })
      .catch(() => undefined);

    return {
      ...created,
      dueDate: created.dueDate?.toISOString() ?? null,
      completedAt: created.completedAt?.toISOString() ?? null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  }

  @Patch('tasks/:id')
  async updateTask(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateTaskSchema))
    body: z.infer<typeof updateTaskSchema>,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const existing = await this.prisma.editorialTask.findUnique({
      where: { id },
      include: { journal: { select: { acronym: true } } },
    });
    if (!existing) throw new NotFoundException('Task not found.');

    const isChief = hasJournalRole(actor, existing.journalId, TASK_MANAGER_ROLES);
    const isAssignee = existing.assignedToId === actor.id;
    if (!isChief && !isAssignee) {
      throw new ForbiddenException('You are not authorized to update this task.');
    }
    // Open tasks grant access, so a finished task must not be reopened by the person it grants access to.
    if (existing.status === 'DONE' && !isChief) {
      throw new ForbiddenException('This task is complete. Ask the Chief Editor to reopen it.');
    }
    if (body.assignedToId && isChief && body.assignedToId !== existing.assignedToId) {
      const assignee = await this.findActiveMember(existing.journalId, body.assignedToId);
      if (!assignee) throw new BadRequestException('Selected user is not an active member of this journal.');
      if (assignee.role?.name === 'REVIEWER' && existing.taskType !== 'REVIEWER_TASK') {
        throw new BadRequestException('Reviewers can only be given reviewer tasks.');
      }
    }

    const updated = await this.prisma.editorialTask.update({
      where: { id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.status === 'DONE' ? { completedAt: new Date() } : body.status ? { completedAt: null } : {}),
        ...(body.completionNote !== undefined ? { completionNote: body.completionNote } : {}),
        ...(isChief && body.assignedToId ? { assignedToId: body.assignedToId } : {}),
        ...(isChief && body.priority ? { priority: body.priority } : {}),
        ...(isChief && body.dueDate !== undefined ? { dueDate: body.dueDate ? new Date(body.dueDate) : null } : {}),
      },
      include: {
        assignedTo: { select: { id: true, fullName: true, email: true } },
        assignedBy: { select: { id: true, fullName: true } },
      },
    });

    if (body.status === 'DONE' && existing.assignedById && existing.assignedById !== actor.id) {
      await this.prisma.inAppNotification
        .create({
          data: {
            userId: existing.assignedById,
            journalId: existing.journalId,
            title: `Task Done (${existing.journal.acronym})`,
            message: `${actor.fullName} completed: "${existing.title}"${body.completionNote ? ` — ${body.completionNote}` : ''}`,
            linkUrl: '/editorial?tab=tasks',
          },
        })
        .catch(() => undefined);
    }

    return {
      ...updated,
      dueDate: updated.dueDate?.toISOString() ?? null,
      completedAt: updated.completedAt?.toISOString() ?? null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  }

  @Delete('tasks/:id')
  async deleteTask(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAdmin() actor: RequestAdminContext,
  ) {
    const existing = await this.prisma.editorialTask.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Task not found.');
    if (!hasJournalRole(actor, existing.journalId, TASK_MANAGER_ROLES)) {
      throw new ForbiddenException('Only the Chief Editor can delete tasks.');
    }
    await this.prisma.editorialTask.delete({ where: { id } });
    return { deleted: true };
  }
}
