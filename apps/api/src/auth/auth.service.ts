import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateOpaqueToken,
  generateTotpSecret,
  sha256Hex,
  verifyTotpCode,
} from '../common/security';
import type { RequestAdminContext } from '../common/decorators';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const RESET_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  private getEncryptionKey(): string {
    const key = this.config.get<string>('ENCRYPTION_KEY');
    if (key && key.length >= 32) return key;
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new Error('ENCRYPTION_KEY (min 32 chars) must be set in production');
    }
    return 'dev-only-insecure-key-do-not-use-in-production-ijfma';
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  getCookieConfig() {
    const ttlHours = Math.max(1, Math.min(72, Number(this.config.get<string>('SESSION_TTL_HOURS') || 12)));
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    const secure = this.config.get<string>('COOKIE_SECURE') === 'true' || isProd;
    const sameSiteRaw = (this.config.get<string>('COOKIE_SAMESITE') || 'lax').toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      sameSiteRaw === 'strict' ? 'strict' : sameSiteRaw === 'none' ? 'none' : 'lax';
    const cookieName = this.config.get<string>('SESSION_COOKIE_NAME') || 'ijfma_session';
    return {
      cookieName,
      ttlMs: ttlHours * 60 * 60 * 1000,
      options: {
        httpOnly: true,
        secure,
        sameSite,
        path: '/',
        // No maxAge/expires -> browser session cookie (auto-cleared when browser closes).
        // Server-side DB session still enforces expiresAt (ttlMs).
      },
    };
  }

  async login(
    email: string,
    password: string,
    totpCode: string | undefined,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({
      where: { email: normalizedEmail },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      await this.audit.log({
        actorEmail: normalizedEmail,
        action: 'auth.login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'invalid_credentials_or_inactive' },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.login_locked',
        resourceType: 'session',
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Account temporarily locked due to repeated failed attempts. Try again later.');
    }

    const passwordValid = await this.verifyPassword(user.passwordHash, password);
    if (!passwordValid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
      await this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCK_DURATION_MS) : null,
        },
      });
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'bad_password', locked: shouldLock },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.twoFactorEnabled) {
      if (!totpCode) {
        return { requiresTwoFactor: true as const };
      }
      if (!user.twoFactorSecretEnc) {
        throw new UnauthorizedException('Two-factor configuration invalid. Contact a Super Administrator.');
      }
      const decrypted = decryptSecret(user.twoFactorSecretEnc, this.getEncryptionKey());
      if (!verifyTotpCode(decrypted, totpCode)) {
        await this.audit.log({
          actorId: user.id,
          actorEmail: user.email,
          action: 'auth.login_2fa_failed',
          resourceType: 'session',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        });
        throw new UnauthorizedException('Invalid two-factor authentication code');
      }
    }

    const { ttlMs } = this.getCookieConfig();
    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + ttlMs);

    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      }),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash,
          csrfToken,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent?.slice(0, 400) ?? null,
          expiresAt,
        },
      }),
    ]);

    const roles = user.userRoles.map((ur) => ur.role.name);
    const permissions = Array.from(
      new Set(
        user.userRoles.flatMap((ur) =>
          ur.role.rolePermissions.map((rp) => rp.permission.code),
        ),
      ),
    );

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.login_success',
      resourceType: 'session',
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return {
      requiresTwoFactor: false as const,
      sessionToken: rawToken,
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        isActive: user.isActive,
        twoFactorEnabled: user.twoFactorEnabled,
        roles,
        permissions,
        lastLoginAt: new Date().toISOString(),
      },
    };
  }

  async logout(admin: RequestAdminContext, meta: { ipAddress: string | null; userAgent: string | null }) {
    await this.prisma.session.update({
      where: { id: admin.sessionId },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.logout',
      resourceType: 'session',
      resourceId: admin.sessionId,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
  }

  async requestPasswordReset(email: string, meta: { ipAddress: string | null; userAgent: string | null }) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalizedEmail } });

    if (user && user.isActive) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + RESET_TTL_MS);

      await this.prisma.$transaction([
        this.prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        this.prisma.passwordResetToken.create({
          data: { userId: user.id, tokenHash, expiresAt },
        }),
      ]);

      const adminUrl = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
      const resetUrl = `${adminUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
      const sent = await this.mailer.sendPasswordReset(user.email, resetUrl);

      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.password_reset_requested',
        resourceType: 'admin_user',
        resourceId: user.id,
        outcome: sent ? 'SUCCESS' : 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { smtpConfigured: this.mailer.isConfigured() },
      });
    }

    // Always return identical neutral response to prevent account enumeration.
    return {
      message: 'If an active administrator account exists for that email, reset instructions will be sent.',
      smtpConfigured: this.mailer.isConfigured(),
    };
  }

  async resetPassword(
    rawToken: string,
    newPassword: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const tokenHash = sha256Hex(rawToken);
    const resetRecord = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date() || !resetRecord.user.isActive) {
      throw new BadRequestException('Password reset token is invalid or has expired');
    }

    const passwordHash = await this.hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.adminUser.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      }),
      // Revoke all existing sessions on password reset
      this.prisma.session.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: resetRecord.userId,
      actorEmail: resetRecord.user.email,
      action: 'auth.password_reset_completed',
      resourceType: 'admin_user',
      resourceId: resetRecord.userId,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password updated successfully. Please sign in with your new password.' };
  }

  async changePassword(
    admin: RequestAdminContext,
    currentPassword: string,
    newPassword: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    const valid = await this.verifyPassword(user.passwordHash, currentPassword);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (currentPassword === newPassword) {
      throw new ConflictException('New password must differ from the current password');
    }

    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: admin.id },
        data: { passwordHash, passwordChangedAt: new Date() },
      }),
      this.prisma.session.updateMany({
        where: {
          userId: admin.id,
          id: { not: admin.sessionId },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.password_changed',
      resourceType: 'admin_user',
      resourceId: admin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { message: 'Password changed successfully. Other active sessions have been revoked.' };
  }

  async setupTotp(admin: RequestAdminContext) {
    const secret = generateTotpSecret();
    const enc = encryptSecret(secret, this.getEncryptionKey());
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { twoFactorSecretEnc: enc, twoFactorEnabled: false },
    });
    return {
      secret,
      otpAuthUri: buildOtpAuthUri(admin.email, secret),
    };
  }

  async enableTotp(
    admin: RequestAdminContext,
    code: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (!user.twoFactorSecretEnc) {
      throw new BadRequestException('Two-factor setup has not been initiated');
    }
    const secret = decryptSecret(user.twoFactorSecretEnc, this.getEncryptionKey());
    if (!verifyTotpCode(secret, code)) {
      throw new BadRequestException('Invalid verification code');
    }
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { twoFactorEnabled: true },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.2fa_enabled',
      resourceType: 'admin_user',
      resourceId: admin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { enabled: true };
  }

  async disableTotp(
    admin: RequestAdminContext,
    currentPassword: string,
    meta: { ipAddress: string | null; userAgent: string | null },
  ) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (!(await this.verifyPassword(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Incorrect password');
    }
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { twoFactorEnabled: false, twoFactorSecretEnc: null },
    });
    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.2fa_disabled',
      resourceType: 'admin_user',
      resourceId: admin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });
    return { enabled: false };
  }
}
