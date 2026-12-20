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

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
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

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException('Session expired or invalid');
    }

    if (!session.user.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    const roles = session.user.userRoles.map((ur) => ur.role.name);
    const permSet = new Set<string>();
    for (const ur of session.user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    req.admin = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      isActive: session.user.isActive,
      twoFactorEnabled: session.user.twoFactorEnabled,
      roles,
      permissions: Array.from(permSet),
      assignedJournalIds: session.user.journalAssignments.map((ja) => ja.journalId),
      sessionId: session.id,
      csrfToken: session.csrfToken,
      lastLoginAt: session.user.lastLoginAt?.toISOString() ?? null,
    };

    // Update lastSeenAt opportunistically without blocking request
    if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
      void this.prisma.session
        .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
        .catch(() => undefined);
    }

    return true;
  }
}

@Injectable()
export class CsrfGuard implements CanActivate {
  private readonly safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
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
 * Enforces journal-level authorization for non-publisher-wide roles.
 * SUPER_ADMIN and users with explicit journal assignments are evaluated here;
 * if an admin has no scoped assignments, access is denied unless they hold a global role.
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
