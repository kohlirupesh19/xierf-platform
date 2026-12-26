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

export function getClientIp(req: Request): string | null {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || null;
}
