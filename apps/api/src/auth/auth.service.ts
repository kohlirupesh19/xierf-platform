import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { MfaMethodType, MfaPolicyMode } from '@prisma/client';
import argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import {
  buildOtpAuthUri,
  decryptSecret,
  describeUserAgent,
  encryptSecret,
  generateNumericOtp,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hashOtp,
  hashRecoveryCode,
  sha256Hex,
  verifyOtpHash,
  verifyTotpCodeWithStep,
} from '../common/security';
import type { RequestAdminContext } from '../common/decorators';
import { evaluateMfaRequired } from './guards';

export const CHALLENGE_COOKIE_NAME = 'ijfma_auth_challenge';

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface PolicySettings {
  mfaPolicyMode: MfaPolicyMode;
  mfaRequiredRoles: string[];
  allowEmailOtp: boolean;
  allowTotp: boolean;
  otpExpirySeconds: number;
  otpResendCooldownSeconds: number;
  otpMaxAttempts: number;
  maxFailedLogins: number;
  lockoutMinutes: number;
  sessionIdleMinutes: number;
  sessionAbsoluteHours: number;
  rememberMeDays: number;
  requireEmailVerification: boolean;
  passwordHistoryCount: number;
  updatedAt: Date;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, Math.min(6, local.length - visible.length)))}@${domain}`;
}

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

  private getOtpLength(): number {
    const configured = Number(this.config.get<string>('AUTH_OTP_LENGTH') || 6);
    return Math.max(6, Math.min(8, Number.isFinite(configured) ? configured : 6));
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

  getCookieConfig(rememberMe = false, rememberMeDays = 14) {
    const ttlHours = Math.max(1, Math.min(72, Number(this.config.get<string>('SESSION_TTL_HOURS') || 12)));
    const isProd = this.config.get<string>('NODE_ENV') === 'production';
    const secure = this.config.get<string>('COOKIE_SECURE') === 'true' || isProd;
    const sameSiteRaw = (this.config.get<string>('COOKIE_SAMESITE') || 'lax').toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      sameSiteRaw === 'strict' ? 'strict' : sameSiteRaw === 'none' ? 'none' : 'lax';
    const cookieName = this.config.get<string>('SESSION_COOKIE_NAME') || 'ijfma_session';
    const ttlMs = rememberMe
      ? Math.max(1, Math.min(30, rememberMeDays)) * 24 * 60 * 60 * 1000
      : ttlHours * 60 * 60 * 1000;

    return {
      cookieName,
      challengeCookieName: CHALLENGE_COOKIE_NAME,
      ttlMs,
      options: {
        httpOnly: true,
        secure,
        sameSite,
        path: '/',
        ...(rememberMe ? { maxAge: ttlMs } : {}),
      },
      challengeOptions: (maxAgeMs: number) => ({
        httpOnly: true,
        secure,
        sameSite,
        path: '/',
        maxAge: maxAgeMs,
      }),
    };
  }

  async getSecuritySettings(): Promise<PolicySettings> {
    const row = await this.prisma.authSecuritySettings.findUnique({ where: { id: 'default' } });
    if (row) return row;

    return this.prisma.authSecuritySettings.upsert({
      where: { id: 'default' },
      create: {
        id: 'default',
        otpExpirySeconds: Math.max(120, Math.min(900, Number(this.config.get<string>('AUTH_OTP_EXPIRY') || 300))),
        otpResendCooldownSeconds: Math.max(
          30,
          Math.min(300, Number(this.config.get<string>('AUTH_OTP_RESEND_COOLDOWN') || 60)),
        ),
        otpMaxAttempts: Math.max(3, Math.min(10, Number(this.config.get<string>('AUTH_OTP_MAX_ATTEMPTS') || 5))),
        sessionIdleMinutes: Math.max(
          5,
          Math.min(480, Number(this.config.get<string>('SESSION_IDLE_TIMEOUT') || 30)),
        ),
        sessionAbsoluteHours: Math.max(
          1,
          Math.min(72, Number(this.config.get<string>('SESSION_TTL_HOURS') || 12)),
        ),
      },
      update: {},
    });
  }

  getAuthStatusPublic() {
    return {
      internalAuthEnabled: true,
      oidcEnabled: false,
      provider: 'internal',
      smtpConfigured: this.mailer.isConfigured(),
      otpLength: this.getOtpLength(),
    };
  }

  private async findUserByIdentifier(identifier: string) {
    const normalized = identifier.trim().toLowerCase();
    return this.prisma.adminUser.findFirst({
      where: {
        OR: [{ email: normalized }, { username: normalized }],
      },
      include: {
        journalAssignments: { select: { journalId: true } },
        mfaMethods: true,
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
  }

  private buildSafeUser(
    user: {
      id: string;
      email: string;
      username: string | null;
      fullName: string;
      isActive: boolean;
      emailVerified: boolean;
      accountStatus: string;
      preferredMfaMethod: string | null;
      mustChangePassword: boolean;
      requireMfaReenroll: boolean;
      twoFactorEnabled: boolean;
      lastLoginAt: Date | null;
      journalAssignments?: Array<{ journalId: string }>;
      userRoles: Array<{
        role: { name: string; rolePermissions: Array<{ permission: { code: string } }> };
      }>;
    },
    mfaRequired: boolean,
  ) {
    const roles = user.userRoles.map((ur) => ur.role.name);
    const permissions = Array.from(
      new Set(
        user.userRoles.flatMap((ur) => ur.role.rolePermissions.map((rp) => rp.permission.code)),
      ),
    );
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      isActive: user.isActive,
      emailVerified: user.emailVerified,
      accountStatus: user.accountStatus,
      preferredMfaMethod: user.preferredMfaMethod,
      mustChangePassword: user.mustChangePassword,
      requireMfaReenroll: user.requireMfaReenroll,
      twoFactorEnabled: user.twoFactorEnabled,
      mfaRequired,
      roles,
      permissions,
      assignedJournalIds: user.journalAssignments?.map((j) => j.journalId) ?? [],
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    };
  }

  private async issueAuthenticatedSession(
    user: Awaited<ReturnType<AuthService['findUserByIdentifier']>> & {},
    settings: PolicySettings,
    opts: { rememberMe: boolean; authMethod: string; meta: RequestMeta },
  ) {
    const now = new Date();
    const { ttlMs } = this.getCookieConfig(opts.rememberMe, settings.rememberMeDays);
    const absoluteMs = opts.rememberMe
      ? ttlMs
      : Math.max(1, Math.min(72, settings.sessionAbsoluteHours)) * 60 * 60 * 1000;
    const expiresAt = new Date(Date.now() + absoluteMs);
    const idleExpiresAt = new Date(
      Math.min(expiresAt.getTime(), Date.now() + settings.sessionIdleMinutes * 60_000),
    );

    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = generateOpaqueToken(24);
    const deviceLabel = describeUserAgent(opts.meta.userAgent);

    // Check if this device/IP combo was previously used (new device notification)
    const previousKnown = await this.prisma.session.findFirst({
      where: {
        userId: user.id,
        deviceLabel,
        ipAddress: opts.meta.ipAddress ?? undefined,
      },
      select: { id: true },
    });

    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      }),
      this.prisma.session.create({
        data: {
          userId: user.id,
          tokenHash,
          csrfToken,
          ipAddress: opts.meta.ipAddress,
          userAgent: opts.meta.userAgent?.slice(0, 400) ?? null,
          deviceLabel,
          authMethod: opts.authMethod,
          rememberMe: opts.rememberMe,
          idleExpiresAt,
          expiresAt,
        },
      }),
    ]);

    const roles = user.userRoles.map((ur) => ur.role.name);
    const mfaRequired = evaluateMfaRequired(roles, settings.mfaPolicyMode, settings.mfaRequiredRoles);

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.login_success',
      resourceType: 'session',
      outcome: 'SUCCESS',
      ipAddress: opts.meta.ipAddress,
      userAgent: opts.meta.userAgent,
      metadata: { authMethod: opts.authMethod, rememberMe: opts.rememberMe, deviceLabel },
    });

    // Fire non-blocking new device login alert when SMTP is configured
    if (!previousKnown && this.mailer.isConfigured()) {
      void this.mailer
        .sendNewDeviceLogin(user.email, {
          userName: user.fullName,
          deviceLabel,
          ipAddress: opts.meta.ipAddress,
          authMethod: opts.authMethod,
          timeIso: now.toISOString(),
        })
        .catch(() => undefined);
    }

    return {
      sessionToken: rawToken,
      csrfToken,
      expiresAt: expiresAt.toISOString(),
      rememberMe: opts.rememberMe,
      user: this.buildSafeUser({ ...user, lastLoginAt: now }, mfaRequired),
    };
  }

  private getAvailableMfaMethods(
    user: {
      twoFactorEnabled: boolean;
      twoFactorSecretEnc: string | null;
      mfaMethods: Array<{ methodType: MfaMethodType; isEnabled: boolean; encryptedSecret: string | null }>;
    },
    settings: PolicySettings,
  ): Array<'EMAIL_OTP' | 'TOTP'> {
    const methods: Array<'EMAIL_OTP' | 'TOTP'> = [];
    if (settings.allowEmailOtp) methods.push('EMAIL_OTP');
    const totpRow = user.mfaMethods.find((m) => m.methodType === 'TOTP' && m.isEnabled && m.encryptedSecret);
    if (settings.allowTotp && (totpRow || (user.twoFactorEnabled && user.twoFactorSecretEnc))) {
      methods.push('TOTP');
    }
    return methods;
  }

  async login(
    identifier: string,
    password: string,
    rememberMe: boolean,
    totpCode: string | undefined,
    meta: RequestMeta,
  ) {
    const settings = await this.getSecuritySettings();
    const user = await this.findUserByIdentifier(identifier);
    const normalized = identifier.trim().toLowerCase();

    if (!user || !user.isActive || user.accountStatus === 'SUSPENDED') {
      await this.audit.log({
        actorEmail: normalized,
        action: 'auth.login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: user?.accountStatus === 'SUSPENDED' ? 'suspended' : 'invalid_credentials_or_inactive' },
      });
      throw new UnauthorizedException('Invalid email/username or password');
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
      throw new UnauthorizedException(
        'Your account is temporarily locked due to repeated failed attempts. Try again later or reset your password.',
      );
    }

    const passwordValid =
      user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash
        ? false
        : await this.verifyPassword(user.passwordHash, password);
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.password_login_blocked_otp_only',
        resourceType: 'session',
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new ForbiddenException(
        'This protected Super Admin account uses passwordless Email OTP authentication only. Sign in at /platform-admin/login.',
      );
    }
    if (!passwordValid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= settings.maxFailedLogins;
      await this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + settings.lockoutMinutes * 60_000) : null,
          accountStatus: shouldLock ? 'LOCKED' : user.accountStatus,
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
      if (shouldLock && this.mailer.isConfigured()) {
        void this.mailer
          .sendSuspiciousLogin(user.email, {
            userName: user.fullName,
            reason: `Account locked for ${settings.lockoutMinutes} minutes after ${settings.maxFailedLogins} failed password attempts.`,
            ipAddress: meta.ipAddress,
            deviceLabel: describeUserAgent(meta.userAgent),
            timeIso: new Date().toISOString(),
          })
          .catch(() => undefined);
      }
      throw new UnauthorizedException('Invalid email/username or password');
    }

    // Check email verification independently of login MFA
    if (!user.emailVerified && settings.requireEmailVerification) {
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.login_email_unverified',
        resourceType: 'admin_user',
        resourceId: user.id,
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      // Attempt to send verification OTP if SMTP is configured and cooldown permits
      if (this.mailer.isConfigured()) {
        await this.issueEmailVerificationOtpInternal(user, settings, meta).catch(() => undefined);
      }
      return {
        requiresEmailVerification: true as const,
        requiresMfa: false as const,
        requiresTwoFactor: false as const,
        email: user.email,
        maskedEmail: maskEmail(user.email),
        message: 'Please verify your email address before signing in.',
      };
    }

    const roles = user.userRoles.map((ur) => ur.role.name);
    const mfaRequiredByPolicy = evaluateMfaRequired(
      roles,
      settings.mfaPolicyMode,
      settings.mfaRequiredRoles,
    );
    const availableMethods = this.getAvailableMfaMethods(user, settings);
    const totpEnrolled = availableMethods.includes('TOTP');
    const needsMfa = mfaRequiredByPolicy || totpEnrolled;

    // Reset failed password attempts once password check passes
    await this.prisma.adminUser.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        ...(user.accountStatus === 'LOCKED' ? { accountStatus: 'ACTIVE' } : {}),
      },
    });

    if (!needsMfa || availableMethods.length === 0) {
      if (mfaRequiredByPolicy && availableMethods.length === 0) {
        throw new ServiceUnavailableException(
          'Multi-factor authentication is required by policy, but no MFA method is enabled on the server.',
        );
      }
      const session = await this.issueAuthenticatedSession(user, settings, {
        rememberMe,
        authMethod: 'password',
        meta,
      });
      return {
        requiresMfa: false as const,
        requiresTwoFactor: false as const,
        ...session,
      };
    }

    // Inline TOTP verification if caller provided totpCode directly
    if (totpCode && totpEnrolled) {
      const ok = await this.verifyUserTotp(user, totpCode);
      if (!ok) {
        await this.audit.log({
          actorId: user.id,
          actorEmail: user.email,
          action: 'auth.login_2fa_failed',
          resourceType: 'session',
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { method: 'TOTP' },
        });
        throw new UnauthorizedException('Invalid authenticator code');
      }
      const session = await this.issueAuthenticatedSession(user, settings, {
        rememberMe,
        authMethod: 'password_totp',
        meta,
      });
      return {
        requiresMfa: false as const,
        requiresTwoFactor: false as const,
        ...session,
      };
    }

    // Choose default MFA method: user preference if available, else EMAIL_OTP if allowed, else TOTP
    const preferred =
      user.preferredMfaMethod === 'TOTP' && availableMethods.includes('TOTP')
        ? 'TOTP'
        : user.preferredMfaMethod === 'EMAIL_OTP' && availableMethods.includes('EMAIL_OTP')
          ? 'EMAIL_OTP'
          : availableMethods.includes('EMAIL_OTP')
            ? 'EMAIL_OTP'
            : 'TOTP';

    const rawChallengeToken = generateOpaqueToken(32);
    const challengeHash = sha256Hex(rawChallengeToken);
    const expiresAt = new Date(Date.now() + settings.otpExpirySeconds * 1000);
    const purpose = preferred === 'EMAIL_OTP' ? 'LOGIN_EMAIL_OTP' : 'LOGIN_TOTP';
    const pepper = this.getEncryptionKey();

    // Invalidate previous unconsumed login challenges for this user
    await this.prisma.authenticationChallenge.updateMany({
      where: {
        userId: user.id,
        purpose: { in: ['LOGIN_EMAIL_OTP', 'LOGIN_TOTP'] },
        consumedAt: null,
      },
      data: { consumedAt: new Date() },
    });

    const challenge = await this.prisma.authenticationChallenge.create({
      data: {
        userId: user.id,
        challengeHash,
        purpose,
        method: preferred,
        rememberMe,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent?.slice(0, 400) ?? null,
        maxAttempts: settings.otpMaxAttempts,
        expiresAt,
      },
    });

    if (preferred === 'EMAIL_OTP') {
      const otpCode = generateNumericOtp(this.getOtpLength());
      const otpHash = hashOtp(otpCode, challenge.id, pepper);
      await this.prisma.authenticationChallenge.update({
        where: { id: challenge.id },
        data: { otpHash, lastSentAt: new Date(), resendCount: 0 },
      });

      const delivery = await this.mailer.sendLoginOtp(user.email, {
        userName: user.fullName,
        otpCode,
        expiryMinutes: Math.max(1, Math.round(settings.otpExpirySeconds / 60)),
        ipAddress: meta.ipAddress,
        deviceLabel: describeUserAgent(meta.userAgent),
      });

      if (!delivery.sent) {
        // Never pretend OTP was sent — remove challenge and fail clearly!
        await this.prisma.authenticationChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
        await this.audit.log({
          actorId: user.id,
          actorEmail: user.email,
          action: 'auth.otp_delivery_failed',
          resourceType: 'authentication_challenge',
          resourceId: challenge.id,
          outcome: 'FAILURE',
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          metadata: { reason: delivery.reason },
        });
        // If TOTP is enrolled as fallback, switch seamlessly instead of hard-failing
        if (totpEnrolled) {
          const fallbackChallenge = await this.prisma.authenticationChallenge.create({
            data: {
              userId: user.id,
              challengeHash,
              purpose: 'LOGIN_TOTP',
              method: 'TOTP',
              rememberMe,
              ipAddress: meta.ipAddress,
              userAgent: meta.userAgent?.slice(0, 400) ?? null,
              maxAttempts: settings.otpMaxAttempts,
              expiresAt,
            },
          });
          return {
            requiresMfa: true as const,
            requiresTwoFactor: true as const,
            challengeToken: rawChallengeToken,
            challengeId: fallbackChallenge.id,
            method: 'TOTP' as const,
            availableMethods: ['TOTP'] as Array<'EMAIL_OTP' | 'TOTP'>,
            maskedEmail: maskEmail(user.email),
            expiresInSeconds: settings.otpExpirySeconds,
            resendCooldownSeconds: settings.otpResendCooldownSeconds,
            recoveryCodesAvailable: (await this.countUnusedRecoveryCodes(user.id)) > 0,
            notice: 'Email OTP delivery is temporarily unavailable. Enter a code from your authenticator app.',
          };
        }
        throw new ServiceUnavailableException(
          delivery.reason === 'smtp_not_configured'
            ? 'Email OTP delivery is not configured on this server yet (SMTP_HOST missing). Configure SMTP or contact your administrator.'
            : 'Failed to deliver the verification code email. Please try again shortly.',
        );
      }

      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.otp_issued',
        resourceType: 'authentication_challenge',
        resourceId: challenge.id,
        outcome: 'SUCCESS',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { method: 'EMAIL_OTP', expirySeconds: settings.otpExpirySeconds },
      });
    }

    const recoveryCodesAvailable = (await this.countUnusedRecoveryCodes(user.id)) > 0;
    return {
      requiresMfa: true as const,
      requiresTwoFactor: true as const,
      challengeToken: rawChallengeToken,
      challengeId: challenge.id,
      method: preferred,
      availableMethods,
      maskedEmail: maskEmail(user.email),
      expiresInSeconds: settings.otpExpirySeconds,
      resendCooldownSeconds: settings.otpResendCooldownSeconds,
      recoveryCodesAvailable,
    };
  }

  // =========================================================
  // PASSWORDLESS SUPER ADMIN EMAIL OTP AUTHENTICATION
  // Strictly restricted to protected EMAIL_OTP_ONLY SUPER_ADMIN accounts.
  // =========================================================

  async requestSuperAdminOtp(email: string, meta: RequestMeta) {
    const normalized = email.trim().toLowerCase();
    const settings = await this.getSecuritySettings();
    const user = await this.findUserByIdentifier(normalized);

    const isAuthorizedOtpOnlySuperAdmin = Boolean(
      user &&
        user.email === normalized &&
        user.isActive &&
        user.accountStatus !== 'SUSPENDED' &&
        user.authenticationPolicy === 'EMAIL_OTP_ONLY' &&
        user.isProtectedAccount &&
        user.userRoles.some((ur) => ur.role.name === 'SUPER_ADMIN'),
    );

    if (!isAuthorizedOtpOnlySuperAdmin || !user) {
      await this.audit.log({
        actorEmail: normalized,
        action: 'auth.super_admin_otp_denied',
        resourceType: 'authentication_challenge',
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'not_authorized_passwordless_super_admin' },
      });
      return {
        sent: true,
        challengeToken: null as string | null,
        challengeId: null as string | null,
        maskedEmail: maskEmail(normalized),
        expiresInSeconds: settings.otpExpirySeconds,
        resendCooldownSeconds: settings.otpResendCooldownSeconds,
        message: 'If that email belongs to an authorized Super Administrator, a 6-digit verification code has been sent.',
      };
    }

    // Enforce per-account resend cooldown (60s default) across new browser sessions!
    const recentChallenge = await this.prisma.authenticationChallenge.findFirst({
      where: { userId: user.id, purpose: 'LOGIN_EMAIL_OTP' },
      orderBy: { createdAt: 'desc' },
    });
    if (recentChallenge?.lastSentAt) {
      const elapsed = Math.floor((Date.now() - recentChallenge.lastSentAt.getTime()) / 1000);
      if (elapsed < settings.otpResendCooldownSeconds) {
        throw new HttpException(
          `Please wait ${settings.otpResendCooldownSeconds - elapsed} seconds before requesting another verification code.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    // Hourly per-account cap prevents abuse across browser restarts
    const sentLastHour = await this.prisma.authenticationChallenge.count({
      where: {
        userId: user.id,
        purpose: 'LOGIN_EMAIL_OTP',
        createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
      },
    });
    if (sentLastHour >= 10) {
      throw new HttpException(
        'Too many verification code requests in the past hour. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Invalidate all previous unconsumed challenges for this Super Admin
    await this.prisma.authenticationChallenge.updateMany({
      where: { userId: user.id, purpose: 'LOGIN_EMAIL_OTP', consumedAt: null },
      data: { consumedAt: new Date() },
    });

    const rawChallengeToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + settings.otpExpirySeconds * 1000);
    const otpCode = generateNumericOtp(this.getOtpLength());
    const pepper = this.getEncryptionKey();

    const challenge = await this.prisma.authenticationChallenge.create({
      data: {
        userId: user.id,
        challengeHash: sha256Hex(rawChallengeToken),
        otpHash: 'pending',
        purpose: 'LOGIN_EMAIL_OTP',
        method: 'EMAIL_OTP',
        rememberMe: false,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent?.slice(0, 400) ?? null,
        maxAttempts: settings.otpMaxAttempts,
        lastSentAt: new Date(),
        expiresAt,
      },
    });

    await this.prisma.authenticationChallenge.update({
      where: { id: challenge.id },
      data: { otpHash: hashOtp(otpCode, challenge.id, pepper) },
    });

    const delivery = await this.mailer.sendSuperAdminLoginOtp(user.email, {
      userName: user.fullName,
      otpCode,
      expiryMinutes: Math.max(1, Math.round(settings.otpExpirySeconds / 60)),
      ipAddress: meta.ipAddress,
      deviceLabel: describeUserAgent(meta.userAgent),
      timeIso: new Date().toISOString(),
    });

    if (!delivery.sent) {
      await this.prisma.authenticationChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.super_admin_otp_delivery_failed',
        resourceType: 'authentication_challenge',
        resourceId: challenge.id,
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: delivery.reason },
      });
      throw new ServiceUnavailableException(
        delivery.reason === 'smtp_not_configured'
          ? 'SMTP is not configured on this server yet.'
          : 'Failed to deliver verification code email. No session was created.',
      );
    }

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.super_admin_otp_sent',
      resourceType: 'authentication_challenge',
      resourceId: challenge.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { expirySeconds: settings.otpExpirySeconds },
    });

    return {
      sent: true,
      challengeToken: rawChallengeToken,
      challengeId: challenge.id,
      maskedEmail: maskEmail(user.email),
      expiresInSeconds: settings.otpExpirySeconds,
      resendCooldownSeconds: settings.otpResendCooldownSeconds,
      message: 'If that email belongs to an authorized Super Administrator, a 6-digit verification code has been sent.',
    };
  }

  async verifySuperAdminOtp(
    rawChallengeToken: string | undefined,
    code: string,
    challengeId: string | undefined,
    meta: RequestMeta,
  ) {
    const challenge = await this.getActiveChallenge(rawChallengeToken, challengeId);
    const user = challenge.user;

    const validSuperAdmin =
      user.authenticationPolicy === 'EMAIL_OTP_ONLY' &&
      user.isProtectedAccount &&
      user.userRoles.some((ur) => ur.role.name === 'SUPER_ADMIN');
    if (!validSuperAdmin || challenge.method !== 'EMAIL_OTP' || !challenge.otpHash) {
      throw new ForbiddenException('Invalid Super Administrator verification challenge.');
    }

    const ok = verifyOtpHash(code, challenge.id, challenge.otpHash, this.getEncryptionKey());
    if (!ok) {
      const nextAttempts = challenge.attempts + 1;
      const exhausted = nextAttempts >= challenge.maxAttempts;
      await this.prisma.authenticationChallenge.update({
        where: { id: challenge.id },
        data: { attempts: nextAttempts, ...(exhausted ? { consumedAt: new Date() } : {}) },
      });
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.super_admin_otp_failed',
        resourceType: 'authentication_challenge',
        resourceId: challenge.id,
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { attempts: nextAttempts, exhausted },
      });
      if (exhausted) {
        throw new HttpException(
          'Maximum verification attempts reached. Request a new code.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new UnauthorizedException(
        `Invalid verification code. ${challenge.maxAttempts - nextAttempts} attempt(s) remaining.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authenticationChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('This verification code has already been used.');
      }
      if (!user.emailVerified || user.accountStatus === 'PENDING_VERIFICATION') {
        await tx.adminUser.update({
          where: { id: user.id },
          data: {
            emailVerified: true,
            emailVerifiedAt: new Date(),
            accountStatus: 'ACTIVE',
          },
        });
      }
    });

    const settings = await this.getSecuritySettings();
    const session = await this.issueAuthenticatedSession(
      { ...user, emailVerified: true, accountStatus: 'ACTIVE' },
      settings,
      { rememberMe: false, authMethod: 'passwordless_email_otp', meta },
    );

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.super_admin_otp_verified',
      resourceType: 'authentication_challenge',
      resourceId: challenge.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return session;
  }

  private async countUnusedRecoveryCodes(userId: string): Promise<number> {
    return this.prisma.recoveryCode.count({ where: { userId, usedAt: null } });
  }

  private async getActiveChallenge(rawChallengeToken: string | undefined, challengeId?: string) {
    if (!rawChallengeToken || rawChallengeToken.length < 20) {
      throw new UnauthorizedException('Verification session not found or expired. Please sign in again.');
    }
    const challengeHash = sha256Hex(rawChallengeToken);
    const challenge = await this.prisma.authenticationChallenge.findUnique({
      where: { challengeHash },
      include: {
        user: {
          include: {
            journalAssignments: { select: { journalId: true } },
            mfaMethods: true,
            userRoles: {
              include: {
                role: { include: { rolePermissions: { include: { permission: true } } } },
              },
            },
          },
        },
      },
    });

    if (!challenge || (challengeId && challenge.id !== challengeId)) {
      throw new UnauthorizedException('Verification challenge is invalid. Please sign in again.');
    }
    if (challenge.consumedAt) {
      throw new UnauthorizedException('This verification challenge has already been used or invalidated.');
    }
    if (challenge.expiresAt <= new Date()) {
      throw new UnauthorizedException('Verification code expired. Request a new code or sign in again.');
    }
    if (challenge.attempts >= challenge.maxAttempts) {
      throw new HttpException(
        'Maximum verification attempts reached. Please sign in again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (!challenge.user.isActive || challenge.user.accountStatus === 'SUSPENDED') {
      throw new UnauthorizedException('Account is inactive or suspended.');
    }
    return challenge;
  }

  private async verifyUserTotp(
    user: {
      id: string;
      twoFactorSecretEnc: string | null;
      mfaMethods: Array<{ id: string; methodType: MfaMethodType; isEnabled: boolean; encryptedSecret: string | null; lastUsedStep: bigint | null }>;
    },
    code: string,
  ): Promise<boolean> {
    const row = user.mfaMethods.find((m) => m.methodType === 'TOTP' && m.isEnabled && m.encryptedSecret);
    const enc = row?.encryptedSecret ?? user.twoFactorSecretEnc;
    if (!enc) return false;
    const secret = decryptSecret(enc, this.getEncryptionKey());
    const step = verifyTotpCodeWithStep(secret, code, 1, row?.lastUsedStep ?? null);
    if (step === null) return false;

    if (row) {
      await this.prisma.mfaMethod.update({
        where: { id: row.id },
        data: { lastUsedStep: step },
      });
    }
    return true;
  }

  async getChallengeStatus(rawChallengeToken: string | undefined) {
    const challenge = await this.getActiveChallenge(rawChallengeToken);
    const settings = await this.getSecuritySettings();
    const availableMethods = this.getAvailableMfaMethods(challenge.user, settings);
    const cooldownRemaining = challenge.lastSentAt
      ? Math.max(
          0,
          settings.otpResendCooldownSeconds -
            Math.floor((Date.now() - challenge.lastSentAt.getTime()) / 1000),
        )
      : 0;
    return {
      challengeId: challenge.id,
      method: challenge.method,
      availableMethods,
      maskedEmail: maskEmail(challenge.user.email),
      expiresInSeconds: Math.max(0, Math.floor((challenge.expiresAt.getTime() - Date.now()) / 1000)),
      attemptsRemaining: Math.max(0, challenge.maxAttempts - challenge.attempts),
      resendCooldownSeconds: cooldownRemaining,
      recoveryCodesAvailable: (await this.countUnusedRecoveryCodes(challenge.userId)) > 0,
    };
  }

  async verifyChallengeOtp(
    rawChallengeToken: string | undefined,
    code: string,
    methodOverride: 'EMAIL_OTP' | 'TOTP' | 'RECOVERY_CODE' | undefined,
    challengeId: string | undefined,
    meta: RequestMeta,
  ) {
    const challenge = await this.getActiveChallenge(rawChallengeToken, challengeId);
    const settings = await this.getSecuritySettings();
    const pepper = this.getEncryptionKey();
    const method = methodOverride ?? (challenge.method === 'TOTP' ? 'TOTP' : 'EMAIL_OTP');

    let verified = false;
    let usedRecoveryCodeId: string | null = null;
    let authMethod = 'password_email_otp';

    if (method === 'EMAIL_OTP') {
      if (challenge.method !== 'EMAIL_OTP' || !challenge.otpHash) {
        throw new BadRequestException('Email OTP is not active for this verification step.');
      }
      verified = verifyOtpHash(code, challenge.id, challenge.otpHash, pepper);
      authMethod = 'password_email_otp';
    } else if (method === 'TOTP') {
      if (!settings.allowTotp) {
        throw new ForbiddenException('Authenticator app verification is disabled by policy.');
      }
      verified = await this.verifyUserTotp(challenge.user, code);
      authMethod = 'password_totp';
    } else if (method === 'RECOVERY_CODE') {
      const hash = hashRecoveryCode(code, pepper);
      const rc = await this.prisma.recoveryCode.findFirst({
        where: { userId: challenge.userId, codeHash: hash, usedAt: null },
      });
      if (rc) {
        verified = true;
        usedRecoveryCodeId = rc.id;
        authMethod = 'password_recovery_code';
      }
    }

    if (!verified) {
      const nextAttempts = challenge.attempts + 1;
      const exhausted = nextAttempts >= challenge.maxAttempts;
      await this.prisma.authenticationChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: nextAttempts,
          ...(exhausted ? { consumedAt: new Date() } : {}),
        },
      });
      await this.audit.log({
        actorId: challenge.userId,
        actorEmail: challenge.user.email,
        action: 'auth.otp_failed',
        resourceType: 'authentication_challenge',
        resourceId: challenge.id,
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { method, attempts: nextAttempts, exhausted },
      });
      if (exhausted) {
        throw new HttpException(
          'Too many invalid verification attempts. Please sign in again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      throw new UnauthorizedException(
        `Invalid verification code. ${challenge.maxAttempts - nextAttempts} attempt(s) remaining.`,
      );
    }

    // Atomic single-use consumption prevents OTP replay / race condition!
    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.authenticationChallenge.updateMany({
        where: { id: challenge.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new UnauthorizedException('Verification challenge was already consumed.');
      }
      if (usedRecoveryCodeId) {
        const rcUpdate = await tx.recoveryCode.updateMany({
          where: { id: usedRecoveryCodeId, usedAt: null },
          data: { usedAt: new Date() },
        });
        if (rcUpdate.count !== 1) {
          throw new UnauthorizedException('Recovery code has already been used.');
        }
      }
    });

    const session = await this.issueAuthenticatedSession(challenge.user, settings, {
      rememberMe: challenge.rememberMe,
      authMethod,
      meta,
    });

    await this.audit.log({
      actorId: challenge.userId,
      actorEmail: challenge.user.email,
      action: usedRecoveryCodeId ? 'auth.recovery_code_used' : 'auth.otp_verified',
      resourceType: 'authentication_challenge',
      resourceId: challenge.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { method },
    });

    return session;
  }

  async resendChallengeOtp(
    rawChallengeToken: string | undefined,
    challengeId: string | undefined,
    meta: RequestMeta,
  ) {
    const challenge = await this.getActiveChallenge(rawChallengeToken, challengeId);
    const settings = await this.getSecuritySettings();

    if (!settings.allowEmailOtp) {
      throw new ForbiddenException('Email OTP is disabled by administrator policy.');
    }
    if (challenge.resendCount >= 5) {
      throw new HttpException('Maximum resend limit reached. Please sign in again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (challenge.lastSentAt) {
      const elapsed = Math.floor((Date.now() - challenge.lastSentAt.getTime()) / 1000);
      if (elapsed < settings.otpResendCooldownSeconds) {
        throw new HttpException(
          `Please wait ${settings.otpResendCooldownSeconds - elapsed} seconds before requesting another code.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const otpCode = generateNumericOtp(this.getOtpLength());
    const otpHash = hashOtp(otpCode, challenge.id, this.getEncryptionKey());
    const newExpiry = new Date(Date.now() + settings.otpExpirySeconds * 1000);

    const delivery = await this.mailer.sendLoginOtp(challenge.user.email, {
      userName: challenge.user.fullName,
      otpCode,
      expiryMinutes: Math.max(1, Math.round(settings.otpExpirySeconds / 60)),
      ipAddress: meta.ipAddress,
      deviceLabel: describeUserAgent(meta.userAgent),
    });

    if (!delivery.sent) {
      await this.audit.log({
        actorId: challenge.userId,
        actorEmail: challenge.user.email,
        action: 'auth.otp_resend_failed',
        resourceType: 'authentication_challenge',
        resourceId: challenge.id,
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: delivery.reason },
      });
      throw new ServiceUnavailableException(
        delivery.reason === 'smtp_not_configured'
          ? 'SMTP is not configured on this server yet.'
          : 'Failed to send verification code email. Please try again.',
      );
    }

    // Invalidate previous OTP hash and reset expiry + attempt counter
    await this.prisma.authenticationChallenge.update({
      where: { id: challenge.id },
      data: {
        method: 'EMAIL_OTP',
        purpose: 'LOGIN_EMAIL_OTP',
        otpHash,
        attempts: 0,
        resendCount: challenge.resendCount + 1,
        lastSentAt: new Date(),
        expiresAt: newExpiry,
      },
    });

    await this.audit.log({
      actorId: challenge.userId,
      actorEmail: challenge.user.email,
      action: 'auth.otp_resent',
      resourceType: 'authentication_challenge',
      resourceId: challenge.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { resendCount: challenge.resendCount + 1 },
    });

    return {
      sent: true,
      method: 'EMAIL_OTP' as const,
      expiresInSeconds: settings.otpExpirySeconds,
      resendCooldownSeconds: settings.otpResendCooldownSeconds,
    };
  }

  async switchChallengeMethod(
    rawChallengeToken: string | undefined,
    targetMethod: 'EMAIL_OTP' | 'TOTP',
    meta: RequestMeta,
  ) {
    const challenge = await this.getActiveChallenge(rawChallengeToken);
    const settings = await this.getSecuritySettings();
    const available = this.getAvailableMfaMethods(challenge.user, settings);
    if (!available.includes(targetMethod)) {
      throw new BadRequestException(`${targetMethod} is not available for your account.`);
    }

    if (targetMethod === 'EMAIL_OTP') {
      return this.resendChallengeOtp(rawChallengeToken, challenge.id, meta);
    }

    await this.prisma.authenticationChallenge.update({
      where: { id: challenge.id },
      data: { method: 'TOTP', purpose: 'LOGIN_TOTP' },
    });

    return {
      method: 'TOTP' as const,
      expiresInSeconds: Math.max(0, Math.floor((challenge.expiresAt.getTime() - Date.now()) / 1000)),
    };
  }

  // =========================================================
  // EMAIL OWNERSHIP VERIFICATION (separate from login MFA)
  // =========================================================

  private async issueEmailVerificationOtpInternal(
    user: { id: string; email: string; fullName: string },
    settings: PolicySettings,
    meta: RequestMeta,
  ): Promise<{ sent: boolean; reason?: string }> {
    const recent = await this.prisma.emailVerificationToken.findFirst({
      where: { userId: user.id, verifiedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (recent?.lastSentAt) {
      const elapsed = Math.floor((Date.now() - recent.lastSentAt.getTime()) / 1000);
      if (elapsed < settings.otpResendCooldownSeconds) {
        throw new HttpException(
          `Please wait ${settings.otpResendCooldownSeconds - elapsed} seconds before requesting another verification code.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const tokenId = generateOpaqueToken(24);
    const otpCode = generateNumericOtp(this.getOtpLength());
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    const pepper = this.getEncryptionKey();

    await this.prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, verifiedAt: null },
      data: { verifiedAt: new Date(0) },
    });

    const record = await this.prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256Hex(tokenId),
        otpHash: 'pending',
        emailSnapshot: user.email,
        purpose: 'EMAIL_OWNERSHIP',
        maxAttempts: settings.otpMaxAttempts,
        lastSentAt: new Date(),
        expiresAt,
      },
    });

    await this.prisma.emailVerificationToken.update({
      where: { id: record.id },
      data: { otpHash: hashOtp(otpCode, record.id, pepper) },
    });

    const adminUrl = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
    const delivery = await this.mailer.sendEmailVerification(user.email, {
      userName: user.fullName,
      otpCode,
      expiryMinutes: 10,
      verifyUrl: `${adminUrl}/verify-email?email=${encodeURIComponent(user.email)}`,
    });

    if (!delivery.sent) {
      await this.prisma.emailVerificationToken.delete({ where: { id: record.id } }).catch(() => undefined);
    }

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: delivery.sent ? 'auth.email_verification_sent' : 'auth.email_verification_failed',
      resourceType: 'admin_user',
      resourceId: user.id,
      outcome: delivery.sent ? 'SUCCESS' : 'FAILURE',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { reason: delivery.reason },
    });

    return delivery;
  }

  async sendEmailVerification(email: string, meta: RequestMeta) {
    const settings = await this.getSecuritySettings();
    const user = await this.prisma.adminUser.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user && user.isActive && !user.emailVerified) {
      const delivery = await this.issueEmailVerificationOtpInternal(user, settings, meta);
      if (!delivery.sent) {
        throw new ServiceUnavailableException('Email delivery is currently unavailable. Contact your administrator.');
      }
    }
    return {
      message: 'If an unverified account exists for that email address, a verification code has been sent.',
    };
  }

  async verifyEmailOwnershipOtp(email: string, code: string, meta: RequestMeta) {
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalized } });
    if (!user) {
      throw new BadRequestException('Invalid verification code or email address.');
    }

    const activeToken = await this.prisma.emailVerificationToken.findFirst({
      where: { userId: user.id, verifiedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!activeToken || activeToken.expiresAt <= new Date()) {
      throw new BadRequestException('Verification code expired or not found. Request a new code.');
    }
    if (activeToken.attempts >= activeToken.maxAttempts) {
      throw new HttpException('Maximum attempts exceeded. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const valid = verifyOtpHash(code, activeToken.id, activeToken.otpHash, this.getEncryptionKey());
    if (!valid) {
      await this.prisma.emailVerificationToken.update({
        where: { id: activeToken.id },
        data: { attempts: activeToken.attempts + 1 },
      });
      throw new BadRequestException('Invalid email verification code.');
    }

    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({
        where: { id: activeToken.id },
        data: { verifiedAt: new Date() },
      }),
      this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          emailVerified: true,
          emailVerifiedAt: new Date(),
          ...(user.accountStatus === 'PENDING_VERIFICATION' ? { accountStatus: 'ACTIVE' } : {}),
        },
      }),
    ]);

    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.email_verified',
      resourceType: 'admin_user',
      resourceId: user.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { verified: true, message: 'Email address verified. You can now sign in.' };
  }

  // =========================================================
  // LOGOUT & SESSIONS
  // =========================================================

  async logout(admin: RequestAdminContext, meta: RequestMeta) {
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

  async listSessions(admin: RequestAdminContext) {
    const now = new Date();
    const sessions = await this.prisma.session.findMany({
      where: {
        userId: admin.id,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { lastSeenAt: 'desc' },
    });
    return {
      data: sessions.map((s) => ({
        id: s.id,
        ipAddress: s.ipAddress,
        deviceLabel: s.deviceLabel || describeUserAgent(s.userAgent),
        userAgent: s.userAgent,
        authMethod: s.authMethod,
        rememberMe: s.rememberMe,
        isCurrent: s.id === admin.sessionId,
        lastSeenAt: s.lastSeenAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        createdAt: s.createdAt.toISOString(),
      })),
    };
  }

  async revokeSession(admin: RequestAdminContext, sessionId: string, meta: RequestMeta) {
    const session = await this.prisma.session.findFirst({
      where: { id: sessionId, userId: admin.id, revokedAt: null },
    });
    if (!session) throw new NotFoundException('Active session not found');

    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.session_revoked',
      resourceType: 'session',
      resourceId: session.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { revoked: true, isCurrent: session.id === admin.sessionId };
  }

  async revokeAllSessions(admin: RequestAdminContext, includeCurrent: boolean, meta: RequestMeta) {
    const res = await this.prisma.session.updateMany({
      where: {
        userId: admin.id,
        revokedAt: null,
        ...(includeCurrent ? {} : { id: { not: admin.sessionId } }),
      },
      data: { revokedAt: new Date() },
    });

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.sessions_revoked_all',
      resourceType: 'session',
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { count: res.count, includeCurrent },
    });

    return { revokedCount: res.count };
  }

  // =========================================================
  // PASSWORD MANAGEMENT & HISTORY
  // =========================================================

  private async assertPasswordNotReused(userId: string, currentHash: string, candidate: string, historyCount: number) {
    if (await this.verifyPassword(currentHash, candidate)) {
      throw new ConflictException('New password must differ from your current password.');
    }
    if (historyCount <= 0) return;
    const history = await this.prisma.passwordHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: historyCount,
      select: { passwordHash: true },
    });
    for (const h of history) {
      if (await this.verifyPassword(h.passwordHash, candidate)) {
        throw new ConflictException(`Cannot reuse any of your last ${historyCount} passwords.`);
      }
    }
  }

  async requestPasswordReset(email: string, meta: RequestMeta) {
    const settings = await this.getSecuritySettings();
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalizedEmail } });

    if (
      user &&
      user.authenticationPolicy !== 'EMAIL_OTP_ONLY' &&
      user.isActive &&
      user.accountStatus !== 'SUSPENDED'
    ) {
      const otpCode = generateNumericOtp(this.getOtpLength());
      const expiresAt = new Date(Date.now() + 10 * 60_000);
      const tokenHash = hashOtp(otpCode, user.id, this.getEncryptionKey());

      await this.prisma.$transaction([
        this.prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        this.prisma.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            purpose: 'PASSWORD_RESET_OTP',
            ipAddress: meta.ipAddress,
            expiresAt,
          },
        }),
      ]);

      const adminUrl = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
      const resetUrl = `${adminUrl}/reset-password?email=${encodeURIComponent(user.email)}`;
      const delivery = await this.mailer.sendPasswordResetOtp(user.email, {
        userName: user.fullName,
        otpCode,
        expiryMinutes: 10,
        resetUrl,
        ipAddress: meta.ipAddress,
      });

      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.password_reset_requested',
        resourceType: 'admin_user',
        resourceId: user.id,
        outcome: delivery.sent ? 'SUCCESS' : 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { smtpConfigured: this.mailer.isConfigured(), reason: delivery.reason },
      });

      if (!delivery.sent && !this.mailer.isConfigured()) {
        return {
          message:
            'If an active account exists for that email address, reset instructions will be sent.',
          smtpConfigured: false,
        };
      }
    }

    return {
      message: 'If an active account exists for that email address, a 6-digit password reset code has been sent.',
      smtpConfigured: this.mailer.isConfigured(),
    };
  }

  async resetPassword(
    rawToken: string,
    email: string | undefined,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const settings = await this.getSecuritySettings();
    let resetRecord;

    if (/^\d{6,8}$/.test(rawToken.trim())) {
      if (!email) {
        throw new BadRequestException('Email address is required when resetting with a verification code.');
      }
      const user = await this.prisma.adminUser.findUnique({ where: { email: email.trim().toLowerCase() } });
      if (!user) throw new BadRequestException('Invalid or expired password reset code.');

      const candidateRecord = await this.prisma.passwordResetToken.findFirst({
        where: { userId: user.id, usedAt: null, purpose: 'PASSWORD_RESET_OTP' },
        orderBy: { createdAt: 'desc' },
        include: { user: true },
      });
      if (!candidateRecord || candidateRecord.expiresAt <= new Date()) {
        throw new BadRequestException('Password reset code is invalid or has expired.');
      }
      if (candidateRecord.attempts >= settings.otpMaxAttempts) {
        throw new HttpException('Maximum reset attempts exceeded. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
      }
      const expected = hashOtp(rawToken, user.id, this.getEncryptionKey());
      if (candidateRecord.tokenHash !== expected) {
        await this.prisma.passwordResetToken.update({
          where: { id: candidateRecord.id },
          data: { attempts: candidateRecord.attempts + 1 },
        });
        throw new BadRequestException('Invalid password reset code.');
      }
      resetRecord = candidateRecord;
    } else {
      const tokenHash = sha256Hex(rawToken);
      resetRecord = await this.prisma.passwordResetToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });
      if (!resetRecord || resetRecord.usedAt || resetRecord.expiresAt <= new Date()) {
        throw new BadRequestException('Password reset token is invalid or has expired.');
      }
    }

    if (!resetRecord.user.isActive || resetRecord.user.accountStatus === 'SUSPENDED') {
      throw new BadRequestException('Account is inactive or suspended.');
    }
    if (resetRecord.user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !resetRecord.user.passwordHash) {
      throw new ForbiddenException('Password reset is disabled for passwordless Super Admin accounts.');
    }

    await this.assertPasswordNotReused(
      resetRecord.userId,
      resetRecord.user.passwordHash,
      newPassword,
      settings.passwordHistoryCount,
    );

    const passwordHash = await this.hashPassword(newPassword);

    await this.prisma.$transaction([
      this.prisma.passwordResetToken.update({
        where: { id: resetRecord.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordHistory.create({
        data: { userId: resetRecord.userId, passwordHash: resetRecord.user.passwordHash! },
      }),
      this.prisma.adminUser.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
          ...(resetRecord.user.accountStatus === 'LOCKED' ? { accountStatus: 'ACTIVE' } : {}),
        },
      }),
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

    if (this.mailer.isConfigured()) {
      void this.mailer
        .sendAccountRecovery(resetRecord.user.email, {
          userName: resetRecord.user.fullName,
          detail:
            'Your password was reset successfully and all active sessions were signed out. Multi-factor authentication remains enforced when you sign in again.',
          ipAddress: meta.ipAddress,
          timeIso: new Date().toISOString(),
        })
        .catch(() => undefined);
    }

    return { message: 'Password updated successfully. Please sign in with your new password and complete verification.' };
  }

  async changePassword(
    admin: RequestAdminContext,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ) {
    const settings = await this.getSecuritySettings();
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      throw new ForbiddenException('Password changes are disabled for passwordless Email OTP accounts.');
    }
    const valid = await this.verifyPassword(user.passwordHash, currentPassword);
    if (!valid) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    await this.assertPasswordNotReused(admin.id, user.passwordHash, newPassword, settings.passwordHistoryCount);

    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.passwordHistory.create({
        data: { userId: admin.id, passwordHash: user.passwordHash },
      }),
      this.prisma.adminUser.update({
        where: { id: admin.id },
        data: { passwordHash, passwordChangedAt: new Date(), mustChangePassword: false },
      }),
      this.prisma.session.updateMany({
        where: { userId: admin.id, id: { not: admin.sessionId }, revokedAt: null },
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

    if (this.mailer.isConfigured()) {
      void this.mailer
        .sendPasswordChanged(user.email, {
          userName: user.fullName,
          ipAddress: meta.ipAddress,
          timeIso: new Date().toISOString(),
        })
        .catch(() => undefined);
    }

    return { message: 'Password changed successfully. Other active sessions have been revoked.' };
  }

  // =========================================================
  // MFA MANAGEMENT (Email OTP + TOTP + Recovery Codes)
  // =========================================================

  async getMfaStatus(admin: RequestAdminContext) {
    const [settings, methods, recoveryCount] = await Promise.all([
      this.getSecuritySettings(),
      this.prisma.mfaMethod.findMany({ where: { userId: admin.id } }),
      this.countUnusedRecoveryCodes(admin.id),
    ]);
    const totpRow = methods.find((m) => m.methodType === 'TOTP');
    return {
      mfaRequired: admin.mfaRequired,
      mfaPolicyMode: settings.mfaPolicyMode,
      allowEmailOtp: settings.allowEmailOtp,
      allowTotp: settings.allowTotp,
      emailOtpEnabled: settings.allowEmailOtp,
      totpEnabled: Boolean(totpRow?.isEnabled || admin.twoFactorEnabled),
      preferredMfaMethod: admin.preferredMfaMethod || (settings.allowEmailOtp ? 'EMAIL_OTP' : 'TOTP'),
      recoveryCodesRemaining: recoveryCount,
      requireMfaReenroll: admin.requireMfaReenroll,
      smtpConfigured: this.mailer.isConfigured(),
    };
  }

  async setupTotp(admin: RequestAdminContext) {
    const settings = await this.getSecuritySettings();
    if (!settings.allowTotp) {
      throw new ForbiddenException('Authenticator app MFA is disabled by administrator policy.');
    }
    const secret = generateTotpSecret();
    const enc = encryptSecret(secret, this.getEncryptionKey());
    const issuer = this.config.get<string>('APP_NAME')?.trim() || 'XIERF Dashboard';

    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: admin.id },
        data: { twoFactorSecretEnc: enc },
      }),
      this.prisma.mfaMethod.upsert({
        where: { userId_methodType: { userId: admin.id, methodType: 'TOTP' } },
        create: {
          userId: admin.id,
          methodType: 'TOTP',
          label: 'Authenticator App',
          encryptedSecret: enc,
          isEnabled: false,
        },
        update: {
          encryptedSecret: enc,
          isEnabled: false,
          verifiedAt: null,
        },
      }),
    ]);

    return {
      secret,
      otpAuthUri: buildOtpAuthUri(admin.email, secret, issuer),
    };
  }

  async enableTotp(admin: RequestAdminContext, code: string, meta: RequestMeta) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    const methodRow = await this.prisma.mfaMethod.findUnique({
      where: { userId_methodType: { userId: admin.id, methodType: 'TOTP' } },
    });
    const enc = methodRow?.encryptedSecret ?? user.twoFactorSecretEnc;
    if (!enc) {
      throw new BadRequestException('Two-factor setup has not been initiated.');
    }
    const secret = decryptSecret(enc, this.getEncryptionKey());
    const step = verifyTotpCodeWithStep(secret, code);
    if (step === null) {
      throw new BadRequestException('Invalid verification code. Check your device clock and try again.');
    }

    const existingRecovery = await this.countUnusedRecoveryCodes(admin.id);
    const generatedCodes = existingRecovery === 0 ? generateRecoveryCodes(10) : [];
    const pepper = this.getEncryptionKey();

    await this.prisma.$transaction(async (tx) => {
      await tx.adminUser.update({
        where: { id: admin.id },
        data: {
          twoFactorEnabled: true,
          twoFactorSecretEnc: enc,
          requireMfaReenroll: false,
          preferredMfaMethod: user.preferredMfaMethod ?? 'TOTP',
        },
      });
      await tx.mfaMethod.upsert({
        where: { userId_methodType: { userId: admin.id, methodType: 'TOTP' } },
        create: {
          userId: admin.id,
          methodType: 'TOTP',
          label: 'Authenticator App',
          encryptedSecret: enc,
          isEnabled: true,
          lastUsedStep: step,
          verifiedAt: new Date(),
        },
        update: {
          isEnabled: true,
          lastUsedStep: step,
          verifiedAt: new Date(),
        },
      });
      if (generatedCodes.length > 0) {
        await tx.recoveryCode.createMany({
          data: generatedCodes.map((c) => ({
            userId: admin.id,
            codeHash: hashRecoveryCode(c, pepper),
          })),
        });
      }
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
      metadata: { method: 'TOTP' },
    });

    if (this.mailer.isConfigured()) {
      void this.mailer
        .sendMfaConfigured(user.email, {
          userName: user.fullName,
          methodLabel: 'Authenticator App (TOTP)',
          action: 'enabled',
          ipAddress: meta.ipAddress,
        })
        .catch(() => undefined);
    }

    return {
      enabled: true,
      recoveryCodes: generatedCodes.length > 0 ? generatedCodes : undefined,
    };
  }

  async disableTotp(admin: RequestAdminContext, currentPassword: string, meta: RequestMeta) {
    const settings = await this.getSecuritySettings();
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      throw new ForbiddenException('This account uses passwordless Email OTP only.');
    }
    if (!(await this.verifyPassword(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Incorrect password');
    }
    if (admin.mfaRequired && !settings.allowEmailOtp) {
      throw new BadRequestException(
        'Cannot disable your authenticator app because MFA is mandatory and Email OTP is disabled.',
      );
    }

    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: admin.id },
        data: {
          twoFactorEnabled: false,
          twoFactorSecretEnc: null,
          preferredMfaMethod: settings.allowEmailOtp ? 'EMAIL_OTP' : null,
        },
      }),
      this.prisma.mfaMethod.deleteMany({
        where: { userId: admin.id, methodType: 'TOTP' },
      }),
    ]);

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.2fa_disabled',
      resourceType: 'admin_user',
      resourceId: admin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { method: 'TOTP' },
    });

    if (this.mailer.isConfigured()) {
      void this.mailer
        .sendMfaConfigured(user.email, {
          userName: user.fullName,
          methodLabel: 'Authenticator App (TOTP)',
          action: 'disabled',
          ipAddress: meta.ipAddress,
        })
        .catch(() => undefined);
    }

    return { enabled: false };
  }

  async setPreferredMfaMethod(admin: RequestAdminContext, method: 'EMAIL_OTP' | 'TOTP') {
    const settings = await this.getSecuritySettings();
    if (method === 'EMAIL_OTP' && !settings.allowEmailOtp) {
      throw new BadRequestException('Email OTP is disabled by policy.');
    }
    if (method === 'TOTP' && !admin.twoFactorEnabled) {
      throw new BadRequestException('Set up an authenticator app before selecting it as preferred.');
    }
    await this.prisma.adminUser.update({
      where: { id: admin.id },
      data: { preferredMfaMethod: method },
    });
    return { preferredMfaMethod: method };
  }

  async regenerateRecoveryCodes(admin: RequestAdminContext, currentPassword: string, meta: RequestMeta) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      throw new ForbiddenException('Passwordless Email OTP accounts do not use password-gated recovery codes.');
    }
    if (!(await this.verifyPassword(user.passwordHash, currentPassword))) {
      throw new UnauthorizedException('Incorrect password');
    }
    const codes = generateRecoveryCodes(10);
    const pepper = this.getEncryptionKey();

    await this.prisma.$transaction([
      this.prisma.recoveryCode.deleteMany({ where: { userId: admin.id } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((c) => ({ userId: admin.id, codeHash: hashRecoveryCode(c, pepper) })),
      }),
    ]);

    await this.audit.log({
      actorId: admin.id,
      actorEmail: admin.email,
      action: 'auth.recovery_codes_regenerated',
      resourceType: 'admin_user',
      resourceId: admin.id,
      outcome: 'SUCCESS',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    });

    return { recoveryCodes: codes };
  }

  async getMySecurityActivity(admin: RequestAdminContext) {
    const logs = await this.prisma.auditLog.findMany({
      where: { actorId: admin.id, action: { startsWith: 'auth.' } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
    return {
      data: logs.map((l) => ({
        id: l.id,
        action: l.action,
        outcome: l.outcome,
        ipAddress: l.ipAddress,
        userAgent: l.userAgent,
        deviceLabel: describeUserAgent(l.userAgent),
        metadata: l.metadata,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }

  async getMyDevices(admin: RequestAdminContext) {
    const sessions = await this.prisma.session.findMany({
      where: { userId: admin.id },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
    });
    const map = new Map<
      string,
      {
        deviceLabel: string;
        ipAddress: string | null;
        lastSeenAt: string;
        activeCount: number;
        isCurrent: boolean;
      }
    >();
    const now = new Date();
    for (const s of sessions) {
      const label = s.deviceLabel || describeUserAgent(s.userAgent);
      const key = `${label}::${s.ipAddress || 'unknown'}`;
      const isActive = !s.revokedAt && s.expiresAt > now;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          deviceLabel: label,
          ipAddress: s.ipAddress,
          lastSeenAt: s.lastSeenAt.toISOString(),
          activeCount: isActive ? 1 : 0,
          isCurrent: s.id === admin.sessionId,
        });
      } else {
        if (isActive) existing.activeCount += 1;
        if (s.id === admin.sessionId) existing.isCurrent = true;
      }
    }
    return { data: Array.from(map.values()) };
  }
}
