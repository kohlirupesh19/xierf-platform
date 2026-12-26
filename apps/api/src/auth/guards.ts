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
  // Privileged Super Administrators ALWAYS require MFA regardless of global policy mode.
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

export function isDevAuthDisabled(config: ConfigService): boolean {
  const nodeEnv = (config.get<string>('NODE_ENV') || process.env.NODE_ENV || 'development').toLowerCase();
  const flag = (config.get<string>('DEV_DISABLE_AUTH') || process.env.DEV_DISABLE_AUTH || '').toLowerCase();
  return nodeEnv !== 'production' && flag === 'true';
}

const ALLOWED_DEV_ROLES = new Set(['SUPER_ADMIN', 'CHIEF_EDITOR', 'EDITORIAL_BOARD', 'REVIEWER']);

function addPermissionsForTaskTypes(permSet: Set<string>, taskTypes: string[]): void {
  for (const t of taskTypes) {
    if (t === 'VOLUME_ISSUE') {
      permSet.add('volumes.manage');
      permSet.add('issues.manage');
      permSet.add('special_issues.manage');
    } else if (t === 'ARTICLE_CHECK') {
      permSet.add('articles.manage');
      permSet.add('media.manage');
    } else if (t === 'CONTENT_PAGE' || t === 'JOURNAL_POLICY' || t === 'JOURNAL_MENU') {
      permSet.add('media.manage');
    }
  }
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

    // Reversible local-development review bypass (strictly disabled in production).
    if (isDevAuthDisabled(this.config)) {
      const requestedRaw = String(req.headers['x-dev-portal-role'] || 'SUPER_ADMIN').toUpperCase();
      const targetRole = ALLOWED_DEV_ROLES.has(requestedRaw) ? requestedRaw : 'SUPER_ADMIN';

      const user = await this.prisma.adminUser.findFirst({
        where: {
          isActive: true,
          userRoles: { some: { role: { name: targetRole } } },
        },
        orderBy: [{ email: 'asc' }],
        include: {
          journalAssignments: {
            where: { isActive: true, status: 'ACTIVE' },
            select: { journalId: true },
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

      // Grant task-scoped permissions while the user has open assigned tasks.
      const openDevTasks = await this.prisma.editorialTask
        .findMany({
          where: { assignedToId: user.id, status: { in: ['TODO', 'IN_PROGRESS'] } },
          select: { taskType: true },
        })
        .catch(() => [] as Array<{ taskType: string }>);
      addPermissionsForTaskTypes(permSet, openDevTasks.map((t) => t.taskType));

      req.admin = {
        id: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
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
        assignedJournalIds: user.journalAssignments.map((ja) => ja.journalId),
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
              where: { isActive: true, status: 'ACTIVE' },
              select: { journalId: true },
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

    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    if (session.idleExpiresAt && session.idleExpiresAt <= now) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { revokedAt: now } })
        .catch(() => undefined);
      throw new UnauthorizedException('Session expired due to inactivity. Please sign in again.');
    }

    if (!session.user.isActive || session.user.accountStatus === 'SUSPENDED') {
      throw new UnauthorizedException('Account is inactive or suspended');
    }

    if (session.user.lockedUntil && session.user.lockedUntil > now) {
      throw new UnauthorizedException('Account is temporarily locked');
    }

    const policy = await this.getCachedPolicy();
    const roles = session.user.userRoles.map((ur) => ur.role.name);
    const permSet = new Set<string>();
    for (const ur of session.user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    // Grant task-scoped permissions while the user has open assigned tasks.
    const openTasks = await this.prisma.editorialTask
      .findMany({
        where: { assignedToId: session.user.id, status: { in: ['TODO', 'IN_PROGRESS'] } },
        select: { taskType: true },
      })
      .catch(() => [] as Array<{ taskType: string }>);
    addPermissionsForTaskTypes(permSet, openTasks.map((t) => t.taskType));

    req.admin = {
      id: session.user.id,
      email: session.user.email,
      username: session.user.username,
      fullName: session.user.fullName,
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
      assignedJournalIds: session.user.journalAssignments.map((ja) => ja.journalId),
      sessionId: session.id,
      csrfToken: session.csrfToken,
      lastLoginAt: session.user.lastLoginAt?.toISOString() ?? null,
    };

    // Update lastSeenAt + sliding idle window opportunistically (max once/min)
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

    const hasAll = required.every((code) => req.admin!.permissions.includes(code));
    if (!hasAll) {
      throw new ForbiddenException('Insufficient permissions for this action');
    }

    return true;
  }
}

/**
 * Authoritative guard restricting endpoints strictly to SUPER_ADMIN.
 */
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

/**
 * Enforces journal-level authorization for non-publisher-wide roles.
 * SUPER_ADMIN and PUBLISHER_ADMIN hold publisher-wide access;
 * all other roles require explicit journal assignment.
 */
export function assertJournalAccess(
  admin: RequestAdminContext,
  journalId: string,
): void {
  if (
    admin.roles.includes('SUPER_ADMIN') ||
    admin.roles.includes('PUBLISHER_ADMIN')
  ) {
    return;
  }
  const assigned = admin.assignedJournalIds ?? [];
  if (assigned.length > 0 && assigned.includes(journalId)) {
    return;
  }
  throw new ForbiddenException('You are not authorized to manage this journal');
}

/**
 * Authorizes journal setup/pages/navigation access for publisher-wide admins
 * or Chief Editors strictly assigned to the target journal.
 */
export function assertJournalSetupAccess(
  admin: RequestAdminContext | undefined,
  journalId: string,
): void {
  if (!admin) {
    throw new UnauthorizedException('Authentication required');
  }
  if (
    admin.roles.includes('SUPER_ADMIN') ||
    admin.roles.includes('PUBLISHER_ADMIN') ||
    admin.permissions.includes('journals.manage')
  ) {
    return;
  }
  if (
    (admin.roles.includes('CHIEF_EDITOR') ||
      admin.roles.includes('EDITORIAL_BOARD') ||
      admin.roles.includes('EDITOR')) &&
    (admin.assignedJournalIds ?? []).includes(journalId)
  ) {
    return;
  }
  throw new ForbiddenException('You are not authorized to edit pages or navigation for this journal.');
}
