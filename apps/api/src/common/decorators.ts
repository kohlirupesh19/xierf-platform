import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { PermissionCode } from '@ijfma/shared-types';
import type { Request } from 'express';

export const IS_PUBLIC_KEY = 'ijfma:isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'ijfma:requiredPermissions';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export interface RequestAdminContext {
  id: string;
  email: string;
  username?: string | null;
  fullName: string;
  authenticationPolicy?: 'EMAIL_OTP_ONLY' | 'PASSWORD_REQUIRED';
  isProtectedAccount?: boolean;
  isActive: boolean;
  emailVerified: boolean;
  accountStatus:
    | 'ACTIVE'
    | 'INVITED'
    | 'PENDING_VERIFICATION'
    | 'EMAIL_VERIFIED'
    | 'PENDING_APPROVAL'
    | 'SUSPENDED'
    | 'DEACTIVATED'
    | 'LOCKED'
    | 'RECOVERY_PENDING';
  preferredMfaMethod: 'EMAIL_OTP' | 'TOTP' | 'WEBAUTHN' | null;
  mustChangePassword: boolean;
  requireMfaReenroll: boolean;
  twoFactorEnabled: boolean;
  mfaRequired: boolean;
  roles: string[];
  permissions: string[];
  assignedJournalIds?: string[];
  journalRoles?: Record<string, string[]>;
  taskScopes?: Record<string, string[]>;
  sessionIdleMinutes?: number;
  sessionId: string;
  csrfToken: string;
  lastLoginAt: string | null;
}

export interface AuthedRequest extends Request {
  admin?: RequestAdminContext;
}

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestAdminContext | undefined => {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    return req.admin;
  },
);

/**
 * Uses Express's proxy-aware `req.ip` (governed by `trust proxy`) rather than
 * trusting attacker-controlled leftmost `X-Forwarded-For` values directly.
 */
export function getClientIp(req: Request): string | null {
  const raw = req.ip || req.socket?.remoteAddress || null;
  if (!raw) return null;
  const cleaned = raw.trim().slice(0, 64);
  return /^[:a-fA-F0-9.%]+$/.test(cleaned) ? cleaned : null;
}
