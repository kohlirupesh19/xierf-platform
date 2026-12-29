import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { PermissionCode } from '@ijfma/shared-types';
import { PrismaService } from '../prisma/prisma.module';
import {
  IS_PUBLIC_KEY,
  REQUIRED_PERMISSIONS_KEY,
  type AuthedRequest,
  type RequestAdminContext,
} from '../common/decorators';
import { sha256Hex, timingSafeEqualString } from '../common/security';

export function evaluateMfaRequired(
  roles: string[],
  policyMode: string,
  requiredRoles: string[],
): boolean {
  if (roles.includes('SUPER_ADMIN')) {
    return true;
  }
  switch (policyMode) {
    case 'OPTIONAL':
      return false;
    case 'ALL_USERS':
      return true;
    case 'SUPER_ADMINS_ONLY':
      return false;
    case 'ADMINS_ONLY':
      return roles.some((r) =>
        ['PUBLISHER_ADMIN', 'JOURNAL_ADMIN', 'CHIEF_EDITOR', 'CONTENT_ADMIN'].includes(r),
      );
    case 'SELECTED_ROLES':
      return roles.some((r) => requiredRoles.includes(r));
    default:
      return true;
  }
}

/**
 * Fail-closed development auth bypass: ONLY permitted when NODE_ENV === 'development'.
 */
export function isDevAuthDisabled(config: ConfigService): boolean {
  const nodeEnv = (config.get<string>('NODE_ENV') || process.env.NODE_ENV || 'development').toLowerCase();
  const flag = (config.get<string>('DEV_DISABLE_AUTH') || process.env.DEV_DISABLE_AUTH || '').toLowerCase();
  return nodeEnv === 'development' && flag === 'true';
}

const ALLOWED_DEV_ROLES = new Set(['SUPER_ADMIN', 'CHIEF_EDITOR', 'EDITORIAL_BOARD', 'REVIEWER']);

export const TASK_TYPE_PERMISSIONS: Record<string, PermissionCode[]> = {
  VOLUME_ISSUE: ['volumes.manage', 'issues.manage', 'special_issues.manage'],
  ARTICLE_CHECK: ['articles.manage', 'media.manage'],
  CONTENT_PAGE: ['pages.manage', 'media.manage'],
  JOURNAL_POLICY: ['pages.manage', 'media.manage'],
  JOURNAL_MENU: ['pages.manage', 'media.manage'],
};

const PASSWORD_CHANGE_ALLOWED_PREFIXES = [
  '/api/auth/me',
  '/api/auth/logout',
  '/api/auth/status',
  '/api/auth/workspaces',
  '/api/auth/password/change',
  '/api/auth/change-password',
];

const MFA_REENROLL_ALLOWED_PREFIXES = [
  '/api/auth/me',
  '/api/auth/logout',
  '/api/auth/status',
  '/api/auth/workspaces',
  '/api/auth/mfa/',
  '/api/auth/totp/',
  '/api/auth/security/recovery-codes/',
];

function buildJournalRoleAndTaskMaps(
  globalRoles: string[],
  assignments: Array<{ journalId: string; role?: { name: string } | null }>,
  openTasks: Array<{ journalId: string; taskType: string }>,
): {
  assignedJournalIds: string[];
  journalRoles: Record<string, string[]>;
  taskScopes: Record<string, string[]>;
} {
  const journalRoles: Record<string, string[]> = {};
  const assignedSet = new Set<string>();

  for (const ja of assignments) {
    assignedSet.add(ja.journalId);
    const list = journalRoles[ja.journalId] ?? [];
    if (ja.role?.name) {
      if (!list.includes(ja.role.name)) list.push(ja.role.name);
    } else {
      // Legacy null-roleId fallback: only carry non-Chief journal roles when user holds no other specific role
      for (const r of globalRoles) {
        if (
          ['JOURNAL_ADMIN', 'MANAGING_EDITOR', 'EDITOR', 'EDITORIAL_BOARD', 'REVIEWER'].includes(r) &&
          !list.includes(r)
        ) {
          list.push(r);
        }
      }
    }
    journalRoles[ja.journalId] = list;
  }

  const taskScopes: Record<string, string[]> = {};
  for (const t of openTasks) {
    // Someone whose journal appointment ended keeps no access through leftover tasks.
    if (!assignedSet.has(t.journalId)) continue;
    const list = taskScopes[t.journalId] ?? [];
    if (!list.includes(t.taskType)) list.push(t.taskType);
    taskScopes[t.journalId] = list;
  }

  return {
    assignedJournalIds: Array.from(assignedSet),
    journalRoles,
    taskScopes,
  };
}

function hasAnyTaskGrantingPermission(
  admin: RequestAdminContext,
  permission: PermissionCode,
): boolean {
  const scopes = admin.taskScopes ?? {};
  for (const taskTypes of Object.values(scopes)) {
    for (const tt of taskTypes) {
      const granted = TASK_TYPE_PERMISSIONS[tt];
      if (granted && granted.includes(permission)) {
        return true;
      }
    }
  }
  return false;
}

@Injectable()
export class SessionAuthGuard implements CanActivate {
  private settingsCache: {
    expiresAt: number;
    mfaPolicyMode: string;
    mfaRequiredRoles: string[];
    sessionIdleMinutes: number;
  } | null = null;

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private async getCachedPolicy() {
    if (this.settingsCache && this.settingsCache.expiresAt > Date.now()) {
      return this.settingsCache;
    }
    const row = await this.prisma.authSecuritySettings
      .findUnique({ where: { id: 'default' } })
      .catch(() => null);
    const val = {
      expiresAt: Date.now() + 15_000,
      mfaPolicyMode: row?.mfaPolicyMode ?? 'ALL_USERS',
      mfaRequiredRoles: row?.mfaRequiredRoles ?? ['SUPER_ADMIN', 'PUBLISHER_ADMIN', 'JOURNAL_ADMIN'],
      sessionIdleMinutes: row?.sessionIdleMinutes ?? 30,
    };
    this.settingsCache = val;
    return val;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const now = new Date();

    if (isDevAuthDisabled(this.config)) {
      const requestedRaw = String(req.headers['x-dev-portal-role'] || 'SUPER_ADMIN').toUpperCase();
      const targetRole = ALLOWED_DEV_ROLES.has(requestedRaw) ? requestedRaw : 'SUPER_ADMIN';

      const user = await this.prisma.adminUser.findFirst({
        where: {
          isActive: true,
          accountStatus: 'ACTIVE',
          userRoles: { some: { role: { name: targetRole } } },
        },
        orderBy: [{ email: 'asc' }],
        include: {
          journalAssignments: {
            where: {
              isActive: true,
              status: 'ACTIVE',
              OR: [{ appointmentStart: null }, { appointmentStart: { lte: now } }],
              AND: [{ OR: [{ appointmentEnd: null }, { appointmentEnd: { gt: now } }] }],
            },
            select: { journalId: true, role: { select: { name: true } } },
          },
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!user) {
        throw new UnauthorizedException(
          `Dev auth bypass active, but no active user exists for role ${targetRole}. Run seed-dev-preview-users.ts.`,
        );
      }

      const permSet = new Set<string>();
      for (const ur of user.userRoles) {
        for (const rp of ur.role.rolePermissions) {
          permSet.add(rp.permission.code);
        }
      }
      const roles = user.userRoles.map((ur) => ur.role.name);

      const openDevTasks = await this.prisma.editorialTask
        .findMany({
          where: { assignedToId: user.id, status: { in: ['TODO', 'IN_PROGRESS'] } },
          select: { journalId: true, taskType: true },
        })
        .catch(() => [] as Array<{ journalId: string; taskType: string }>);

      const maps = buildJournalRoleAndTaskMaps(roles, user.journalAssignments, openDevTasks);

      req.admin = {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        authenticationPolicy: user.authenticationPolicy,
        isProtectedAccount: user.isProtectedAccount,
        isActive: user.isActive,
        emailVerified: user.emailVerified,
        accountStatus: user.accountStatus,
        preferredMfaMethod: user.preferredMfaMethod,
        mustChangePassword: false,
        requireMfaReenroll: false,
        twoFactorEnabled: user.twoFactorEnabled,
        mfaRequired: false,
        roles,
        permissions: Array.from(permSet),
        assignedJournalIds: maps.assignedJournalIds,
        journalRoles: maps.journalRoles,
        taskScopes: maps.taskScopes,
        sessionIdleMinutes: 30,
        sessionId: `dev-bypass-${targetRole.toLowerCase()}`,
        csrfToken: 'dev-csrf-bypass-token-local-only',
        lastLoginAt: user.lastLoginAt?.toISOString() ?? new Date().toISOString(),
      };
      return true;
    }

    const cookieName = this.config.get<string>('SESSION_COOKIE_NAME') || 'ijfma_session';
    const rawToken = req.cookies?.[cookieName];

    if (typeof rawToken !== 'string' || rawToken.length < 20) {
      throw new UnauthorizedException('Authentication required');
    }

    const tokenHash = sha256Hex(rawToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            journalAssignments: {
              where: {
                isActive: true,
                status: 'ACTIVE',
                OR: [{ appointmentStart: null }, { appointmentStart: { lte: now } }],
                AND: [{ OR: [{ appointmentEnd: null }, { appointmentEnd: { gt: now } }] }],
              },
              select: { journalId: true, role: { select: { name: true } } },
            },
            userRoles: {
              include: {
                role: {
                  include: {
                    rolePermissions: {
                      include: { permission: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt <= now) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    if (session.idleExpiresAt && session.idleExpiresAt <= now) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { revokedAt: now } })
        .catch(() => undefined);
      throw new UnauthorizedException('Session expired due to inactivity. Please sign in again.');
    }

    if (
      !session.user.isActive ||
      session.user.accountStatus !== 'ACTIVE' ||
      session.user.approvalStatus !== 'APPROVED'
    ) {
      throw new UnauthorizedException('Account is inactive, pending approval, or suspended');
    }

    if (session.user.lockedUntil && session.user.lockedUntil > now) {
      throw new UnauthorizedException('Account is temporarily locked');
    }

    const reqPath = (req.originalUrl || req.url || '').split('?')[0];
    if (session.user.mustChangePassword) {
      const allowed = PASSWORD_CHANGE_ALLOWED_PREFIXES.some((p) => reqPath.startsWith(p));
      if (!allowed) {
        throw new ForbiddenException(
          'PASSWORD_CHANGE_REQUIRED: You must rotate your temporary password before continuing.',
        );
      }
    }
    if (session.user.requireMfaReenroll) {
      const allowed = MFA_REENROLL_ALLOWED_PREFIXES.some((p) => reqPath.startsWith(p));
      if (!allowed) {
        throw new ForbiddenException(
          'MFA_REENROLL_REQUIRED: You must complete multi-factor authentication enrollment before continuing.',
        );
      }
    }

    const policy = await this.getCachedPolicy();
    const roles = session.user.userRoles.map((ur) => ur.role.name);
    const permSet = new Set<string>();
    for (const ur of session.user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    const openTasks = await this.prisma.editorialTask
      .findMany({
        where: { assignedToId: session.user.id, status: { in: ['TODO', 'IN_PROGRESS'] } },
        select: { journalId: true, taskType: true },
      })
      .catch(() => [] as Array<{ journalId: string; taskType: string }>);

    const maps = buildJournalRoleAndTaskMaps(roles, session.user.journalAssignments, openTasks);

    req.admin = {
      id: session.user.id,
      email: session.user.email,
      username: session.user.username,
      fullName: session.user.fullName,
      authenticationPolicy: session.user.authenticationPolicy,
      isProtectedAccount: session.user.isProtectedAccount,
      isActive: session.user.isActive,
      emailVerified: session.user.emailVerified,
      accountStatus: session.user.accountStatus,
      preferredMfaMethod: session.user.preferredMfaMethod,
      mustChangePassword: session.user.mustChangePassword,
      requireMfaReenroll: session.user.requireMfaReenroll,
      twoFactorEnabled: session.user.twoFactorEnabled,
      mfaRequired: evaluateMfaRequired(roles, policy.mfaPolicyMode, policy.mfaRequiredRoles),
      roles,
      permissions: Array.from(permSet),
      assignedJournalIds: maps.assignedJournalIds,
      journalRoles: maps.journalRoles,
      taskScopes: maps.taskScopes,
      sessionIdleMinutes: policy.sessionIdleMinutes,
      sessionId: session.id,
      csrfToken: session.csrfToken,
      lastLoginAt: session.user.lastLoginAt?.toISOString() ?? null,
    };

    if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
      const nextIdle = new Date(
        Math.min(session.expiresAt.getTime(), Date.now() + policy.sessionIdleMinutes * 60_000),
      );
      void this.prisma.session
        .update({
          where: { id: session.id },
          data: { lastSeenAt: now, idleExpiresAt: nextIdle },
        })
        .catch(() => undefined);
    }

    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (isDevAuthDisabled(this.config)) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (this.safeMethods.has(req.method.toUpperCase())) return true;
    if (!req.admin) return false;

    const headerToken = req.headers['x-csrf-token'];
    if (
      typeof headerToken !== 'string' ||
      headerToken.length < 16 ||
      !timingSafeEqualString(headerToken, req.admin.csrfToken)
    ) {
      throw new ForbiddenException('Invalid or missing CSRF token');
    }

    return true;
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionCode[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (!req.admin) {
      throw new UnauthorizedException('Authentication required');
    }

    if (req.admin.roles.includes('SUPER_ADMIN')) {
      return true;
    }

    const hasAll = required.every(
      (code) =>
        req.admin!.permissions.includes(code) || hasAnyTaskGrantingPermission(req.admin!, code),
    );
    if (!hasAll) {
      throw new ForbiddenException('Insufficient permissions for this action');
    }

    return true;
  }
}

export function assertSuperAdmin(admin: RequestAdminContext | undefined): void {
  if (!admin) {
    throw new UnauthorizedException('Authentication required');
  }
  if (!admin.roles.includes('SUPER_ADMIN')) {
    throw new ForbiddenException('This action is restricted to Super Administrators.');
  }
}

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    assertSuperAdmin(req.admin);
    return true;
  }
}

export function isPublisherWideAdmin(admin: RequestAdminContext | undefined): boolean {
  if (!admin) return false;
  return (
    admin.roles.includes('SUPER_ADMIN') ||
    admin.roles.includes('PUBLISHER_ADMIN') ||
    admin.roles.includes('CONTENT_ADMIN') ||
    admin.roles.includes('READ_ONLY_AUDITOR')
  );
}

export function isGlobalPublisherManager(admin: RequestAdminContext | undefined): boolean {
  if (!admin) return false;
  return admin.roles.includes('SUPER_ADMIN') || admin.roles.includes('PUBLISHER_ADMIN');
}

export function getJournalRoles(
  admin: RequestAdminContext | undefined,
  journalId: string,
): string[] {
  if (!admin) return [];
  return admin.journalRoles?.[journalId] ?? [];
}

export function hasJournalRole(
  admin: RequestAdminContext | undefined,
  journalId: string,
  allowedRoles: string[],
): boolean {
  if (!admin) return false;
  if (isGlobalPublisherManager(admin)) return true;
  const rolesOnJournal = getJournalRoles(admin, journalId);
  return rolesOnJournal.some((r) => allowedRoles.includes(r));
}

export function hasJournalTask(
  admin: RequestAdminContext | undefined,
  journalId: string,
  allowedTaskTypes: string[],
): boolean {
  if (!admin || allowedTaskTypes.length === 0) return false;
  const tasksOnJournal = admin.taskScopes?.[journalId] ?? [];
  return tasksOnJournal.some((t) => allowedTaskTypes.includes(t));
}

/**
 * Returns `null` if the actor has publisher-wide access to all journals,
 * or the exact array of `journalId`s the actor is authorized to access for the given roles/tasks.
 */
export function getAccessibleJournalIds(
  admin: RequestAdminContext,
  opts?: {
    allowedRoles?: string[];
    allowedTaskTypes?: string[];
    allowGlobalReadOnly?: boolean;
  },
): string[] | null {
  if (isGlobalPublisherManager(admin)) return null;
  if (opts?.allowGlobalReadOnly && admin.roles.includes('READ_ONLY_AUDITOR')) return null;

  const ids = new Set<string>();
  const journalRoles = admin.journalRoles ?? {};
  for (const [jId, rList] of Object.entries(journalRoles)) {
    if (!opts?.allowedRoles || rList.some((r) => opts.allowedRoles!.includes(r))) {
      ids.add(jId);
    }
  }
  // Fallback for legacy contexts where journalRoles wasn't populated
  if (!admin.journalRoles && admin.assignedJournalIds) {
    for (const jId of admin.assignedJournalIds) {
      ids.add(jId);
    }
  }
  if (opts?.allowedTaskTypes && opts.allowedTaskTypes.length > 0) {
    const taskScopes = admin.taskScopes ?? {};
    for (const [jId, tList] of Object.entries(taskScopes)) {
      if (tList.some((t) => opts.allowedTaskTypes!.includes(t))) {
        ids.add(jId);
      }
    }
  }
  return Array.from(ids);
}

/**
 * Enforces journal-level authorization for non-publisher-wide roles,
 * checking per-journal role assignments and optional journal-bound task scopes.
 */
export function assertJournalAccess(
  admin: RequestAdminContext,
  journalId: string | null | undefined,
  opts?: {
    allowedRoles?: string[];
    allowedTaskTypes?: string[];
    allowNullForPublisherOnly?: boolean;
  },
): void {
  if (!journalId) {
    if (opts?.allowNullForPublisherOnly && isGlobalPublisherManager(admin)) {
      return;
    }
    throw new ForbiddenException(
      'A valid journal scope is required, or publisher-wide authorization is missing.',
    );
  }

  if (isGlobalPublisherManager(admin)) {
    return;
  }

  if (opts?.allowedRoles || opts?.allowedTaskTypes) {
    const roleMatch = opts.allowedRoles
      ? hasJournalRole(admin, journalId, opts.allowedRoles)
      : false;
    const taskMatch = opts.allowedTaskTypes
      ? hasJournalTask(admin, journalId, opts.allowedTaskTypes)
      : false;
    if (roleMatch || taskMatch) return;
    throw new ForbiddenException('You are not authorized to perform this action on this journal');
  }

  const assigned = admin.assignedJournalIds ?? [];
  const taskMatch = (admin.taskScopes?.[journalId]?.length ?? 0) > 0;
  if ((assigned.length > 0 && assigned.includes(journalId)) || taskMatch) {
    return;
  }
  throw new ForbiddenException('You are not authorized to manage this journal');
}

/**
 * Authorizes journal setup/pages/navigation access strictly for publisher-wide managers,
 * journal-assigned Chief Editors / Journal Admins / Managing Editors, or assignees holding
 * an active page/policy/menu task specifically on `journalId`.
 */
export function assertJournalSetupAccess(
  admin: RequestAdminContext | undefined,
  journalId: string,
): void {
  if (!admin) {
    throw new UnauthorizedException('Authentication required');
  }
  if (isGlobalPublisherManager(admin)) {
    return;
  }
  if (
    hasJournalRole(admin, journalId, ['CHIEF_EDITOR', 'JOURNAL_ADMIN', 'MANAGING_EDITOR']) ||
    hasJournalTask(admin, journalId, ['CONTENT_PAGE', 'JOURNAL_POLICY', 'JOURNAL_MENU'])
  ) {
    return;
  }
  throw new ForbiddenException(
    'You are not authorized to edit pages or navigation for this journal.',
  );
}
