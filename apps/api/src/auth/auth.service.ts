import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { MfaMethodType, MfaPolicyMode } from '@prisma/client';
import argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { MailerService } from '../mailer/mailer.module';
import {
  buildOtpAuthUri,
  decryptSecret,
  derivePurposeKey,
  describeUserAgent,
  encryptSecret,
  generateNumericOtp,
  generateOpaqueToken,
  generateRecoveryCodes,
  generateTotpSecret,
  hashOtp,
  hashRecoveryCode,
  resolveMasterEncryptionKey,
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

const MAX_CONCURRENT_ARGON2 = 12;

@Injectable()
export class AuthService implements OnModuleInit {
  private masterKeyCache: string | null = null;
  private dummyPasswordHashPromise: Promise<string> | null = null;
  private activeArgonCount = 0;
  private readonly argonWaitQueue: Array<() => void> = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly mailer: MailerService,
  ) {}

  onModuleInit(): void {
    this.getMasterKey();
  }

  public getMasterKey(): string {
    if (this.masterKeyCache) return this.masterKeyCache;
    this.masterKeyCache = resolveMasterEncryptionKey(
      this.config.get<string>('ENCRYPTION_KEY'),
      this.config.get<string>('NODE_ENV'),
    );
    return this.masterKeyCache;
  }

  public getTotpAesKey(): string {
    return derivePurposeKey(this.getMasterKey(), 'totp-aes');
  }

  public getOtpHmacKey(): string {
    return derivePurposeKey(this.getMasterKey(), 'otp-hmac');
  }

  public getRecoveryHmacKey(): string {
    return derivePurposeKey(this.getMasterKey(), 'recovery-hmac');
  }

  private async withArgonSlot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.activeArgonCount >= MAX_CONCURRENT_ARGON2) {
      await new Promise<void>((resolve) => this.argonWaitQueue.push(resolve));
    }
    this.activeArgonCount += 1;
    try {
      return await fn();
    } finally {
      this.activeArgonCount -= 1;
      const next = this.argonWaitQueue.shift();
      if (next) next();
    }
  }

  private getDummyPasswordHash(): Promise<string> {
    if (!this.dummyPasswordHashPromise) {
      this.dummyPasswordHashPromise = argon2.hash('dummy-timing-equalizer-ijfma-secret!', {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
      });
    }
    return this.dummyPasswordHashPromise;
  }

  public getOtpLength(): number {
    const configured = Number(this.config.get<string>('AUTH_OTP_LENGTH') || 6);
    return Math.max(6, Math.min(8, Number.isFinite(configured) ? configured : 6));
  }

  async hashPassword(password: string): Promise<string> {
    return this.withArgonSlot(() =>
      argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 4,
      }),
    );
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    return this.withArgonSlot(async () => {
      try {
        return await argon2.verify(hash, password);
      } catch {
        return false;
      }
    });
  }

  getCookieConfig(rememberMe = false, rememberMeDays = 14) {
    const ttlHours = Math.max(1, Math.min(72, Number(this.config.get<string>('SESSION_TTL_HOURS') || 12)));
    const nodeEnv = (this.config.get<string>('NODE_ENV') || process.env.NODE_ENV || 'development').toLowerCase();
    const isNonDev = nodeEnv !== 'development' && nodeEnv !== 'test';
    const secure = this.config.get<string>('COOKIE_SECURE') === 'true' || isNonDev;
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
      authenticationPolicy?: 'EMAIL_OTP_ONLY' | 'PASSWORD_REQUIRED';
      isProtectedAccount?: boolean;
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
    sessionIdleMinutes?: number,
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
      authenticationPolicy: user.authenticationPolicy,
      isProtectedAccount: user.isProtectedAccount,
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
      sessionIdleMinutes,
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

    // Only consider device/IP previously known when a verified IP address is present
    const previousKnown = opts.meta.ipAddress
      ? await this.prisma.session.findFirst({
          where: {
            userId: user.id,
            deviceLabel,
            ipAddress: opts.meta.ipAddress,
          },
          select: { id: true },
        })
      : null;

    await this.prisma.$transaction([
      this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          ...(user.accountStatus === 'LOCKED' ? { accountStatus: 'ACTIVE' } : {}),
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
      user: this.buildSafeUser(
        { ...user, lastLoginAt: now },
        mfaRequired,
        settings.sessionIdleMinutes,
      ),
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

  private async recordFailedLoginAttempt(
    user: { id: string; email: string; fullName: string; accountStatus: string },
    settings: PolicySettings,
    meta: RequestMeta,
    reason: string,
  ): Promise<void> {
    const updated = await this.prisma.adminUser.update({
      where: { id: user.id },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });
    const shouldLock = updated.failedLoginAttempts >= settings.maxFailedLogins;
    if (shouldLock) {
      await this.prisma.adminUser.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: new Date(Date.now() + settings.lockoutMinutes * 60_000),
          accountStatus: 'LOCKED',
        },
      });
    }
    await this.audit.log({
      actorId: user.id,
      actorEmail: user.email,
      action: 'auth.login_failed',
      resourceType: 'session',
      outcome: 'FAILURE',
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      metadata: { reason, locked: shouldLock },
    });
    if (shouldLock && this.mailer.isConfigured()) {
      void this.mailer
        .sendSuspiciousLogin(user.email, {
          userName: user.fullName,
          reason: `Account locked for ${settings.lockoutMinutes} minutes after ${settings.maxFailedLogins} failed authentication attempts.`,
          ipAddress: meta.ipAddress,
          deviceLabel: describeUserAgent(meta.userAgent),
          timeIso: new Date().toISOString(),
        })
        .catch(() => undefined);
    }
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
    const now = new Date();

    if (!user) {
      const dummyHash = await this.getDummyPasswordHash();
      await this.verifyPassword(dummyHash, password);
      await this.audit.log({
        actorEmail: normalized,
        action: 'auth.login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: 'invalid_credentials_or_inactive' },
      });
      throw new UnauthorizedException('Invalid email/username or password');
    }

    const allowedAccountStatuses = new Set(['ACTIVE', 'PENDING_VERIFICATION', 'EMAIL_VERIFIED', 'LOCKED']);
    if (
      !user.isActive ||
      !allowedAccountStatuses.has(user.accountStatus) ||
      user.approvalStatus !== 'APPROVED' ||
      (user.accountStatus === 'LOCKED' && !user.lockedUntil)
    ) {
      const dummyHash = await this.getDummyPasswordHash();
      await this.verifyPassword(dummyHash, password);
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: { reason: `status_${user.accountStatus.toLowerCase()}` },
      });
      throw new UnauthorizedException('Invalid email/username or password');
    }

    if (user.lockedUntil && user.lockedUntil > now) {
      const dummyHash = await this.getDummyPasswordHash();
      await this.verifyPassword(dummyHash, password);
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
        'Invalid email/username or password, or your account is temporarily locked.',
      );
    }

    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      const dummyHash = await this.getDummyPasswordHash();
      await this.verifyPassword(dummyHash, password);
      await this.audit.log({
        actorId: user.id,
        actorEmail: user.email,
        action: 'auth.password_login_blocked_otp_only',
        resourceType: 'session',
        outcome: 'DENIED',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedException('Invalid email/username or password');
    }

    const passwordValid = await this.verifyPassword(user.passwordHash, password);
    if (!passwordValid) {
      await this.recordFailedLoginAttempt(user, settings, meta, 'bad_password');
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
      if (this.mailer.isConfigured()) {
        await this.issueEmailVerificationOtpInternal(user, settings, meta).catch(() => undefined);
      }
      return {
        requiresEmailVerification: true as const,
        requiresMfa: false as const,
        requiresTwoFactor: false as const,
        email: normalized.includes('@') ? user.email : undefined,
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

    // Inline TOTP verification BEFORE resetting failedLoginAttempts (prevents unlimited TOTP guessing)
    if (totpCode && totpEnrolled) {
      const ok = await this.verifyUserTotp(user, totpCode);
      if (!ok) {
        await this.recordFailedLoginAttempt(user, settings, meta, 'bad_inline_totp');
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
    const pepper = this.getOtpHmacKey();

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

  async requestSuperAdminOtp(
    email: string,
    meta: RequestMeta,
    existingChallengeToken?: string,
  ) {
    const normalized = email.trim().toLowerCase();
    const settings = await this.getSecuritySettings();
    const user = await this.findUserByIdentifier(normalized);

    const isAuthorizedOtpOnlySuperAdmin = Boolean(
      user &&
        user.email === normalized &&
        user.isActive &&
        user.accountStatus === 'ACTIVE' &&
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
      // Uniform response shape + decoy cookie token prevents Super Admin email enumeration
      return {
        sent: true,
        challengeToken: generateOpaqueToken(32),
        challengeId: crypto.randomUUID(),
        maskedEmail: maskEmail(normalized),
        expiresInSeconds: settings.otpExpirySeconds,
        resendCooldownSeconds: settings.otpResendCooldownSeconds,
        message:
          'If that email belongs to an authorized Super Administrator, a 6-digit verification code has been sent.',
      };
    }

    // Partition cooldown and hourly rate caps by (userId, ipAddress) so unauthenticated external
    // attackers cannot lock out the legitimate Super Admin or invalidate their active OTP.
    const recentFromSameIp = await this.prisma.authenticationChallenge.findFirst({
      where: {
        userId: user.id,
        purpose: 'LOGIN_EMAIL_OTP',
        ipAddress: meta.ipAddress,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (recentFromSameIp?.lastSentAt) {
      const elapsed = Math.floor((Date.now() - recentFromSameIp.lastSentAt.getTime()) / 1000);
      if (elapsed < settings.otpResendCooldownSeconds) {
        throw new HttpException(
          `Please wait ${settings.otpResendCooldownSeconds - elapsed} seconds before requesting another verification code.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60_000);
    const [sentFromIpLastHour, sentTotalLastHour] = await Promise.all([
      this.prisma.authenticationChallenge.count({
        where: {
          userId: user.id,
          purpose: 'LOGIN_EMAIL_OTP',
          ipAddress: meta.ipAddress,
          createdAt: { gte: oneHourAgo },
        },
      }),
      this.prisma.authenticationChallenge.count({
        where: {
          userId: user.id,
          purpose: 'LOGIN_EMAIL_OTP',
          createdAt: { gte: oneHourAgo },
        },
      }),
    ]);
    if (sentFromIpLastHour >= 6 || sentTotalLastHour >= 30) {
      throw new HttpException(
        'Too many verification code requests in the past hour. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Only invalidate the caller's OWN prior challenge (if they presented its cookie),
    // never invalidating a legitimate Super Admin's active OTP in another browser!
    if (existingChallengeToken && existingChallengeToken.length >= 20) {
      await this.prisma.authenticationChallenge.updateMany({
        where: {
          userId: user.id,
          challengeHash: sha256Hex(existingChallengeToken),
          purpose: 'LOGIN_EMAIL_OTP',
          consumedAt: null,
        },
        data: { consumedAt: new Date() },
      });
    }

    const rawChallengeToken = generateOpaqueToken(32);
    const expiresAt = new Date(Date.now() + settings.otpExpirySeconds * 1000);
    const otpCode = generateNumericOtp(this.getOtpLength());
    const pepper = this.getOtpHmacKey();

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

    // Atomic attempt claim BEFORE hash verification eliminates concurrent brute-force TOCTOU
    const claimed = await this.prisma.authenticationChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: challenge.maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) {
      throw new HttpException(
        'Maximum verification attempts reached. Request a new code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const nextAttempts = challenge.attempts + 1;

    const ok =
      verifyOtpHash(code, challenge.id, challenge.otpHash, this.getOtpHmacKey()) ||
      verifyOtpHash(code, challenge.id, challenge.otpHash, this.getMasterKey());
    if (!ok) {
      const exhausted = nextAttempts >= challenge.maxAttempts;
      if (exhausted) {
        await this.prisma.authenticationChallenge.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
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
        `Invalid verification code. ${Math.max(0, challenge.maxAttempts - nextAttempts)} attempt(s) remaining.`,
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
    if (
      !challenge.user.isActive ||
      (challenge.user.accountStatus !== 'ACTIVE' &&
        challenge.user.accountStatus !== 'LOCKED' &&
        challenge.user.accountStatus !== 'EMAIL_VERIFIED')
    ) {
      throw new UnauthorizedException('Account is inactive or suspended.');
    }
    return challenge;
  }

  private async verifyUserTotp(
    user: {
      id: string;
      twoFactorSecretEnc: string | null;
      mfaMethods: Array<{
        id: string;
        methodType: MfaMethodType;
        isEnabled: boolean;
        encryptedSecret: string | null;
        lastUsedStep: bigint | null;
      }>;
    },
    code: string,
  ): Promise<boolean> {
    const row = user.mfaMethods.find(
      (m) => m.methodType === 'TOTP' && m.isEnabled && m.encryptedSecret,
    );
    const enc = row?.encryptedSecret ?? user.twoFactorSecretEnc;
    if (!enc) return false;
    const secret = decryptSecret(enc, this.getTotpAesKey(), this.getMasterKey());
    const step = verifyTotpCodeWithStep(secret, code, 1, row?.lastUsedStep ?? null);
    if (step === null) return false;

    if (row) {
      const updated = await this.prisma.mfaMethod.updateMany({
        where: {
          id: row.id,
          OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
        },
        data: { lastUsedStep: step },
      });
      return updated.count === 1;
    }

    // Legacy user without mfaMethod row: create one atomically so code cannot be replayed
    await this.prisma.mfaMethod.upsert({
      where: { userId_methodType: { userId: user.id, methodType: 'TOTP' } },
      create: {
        userId: user.id,
        methodType: 'TOTP',
        label: 'Authenticator App',
        encryptedSecret: enc,
        isEnabled: true,
        lastUsedStep: step,
        verifiedAt: new Date(),
      },
      update: { lastUsedStep: step },
    });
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
    const otpKey = this.getOtpHmacKey();
    const recoveryKey = this.getRecoveryHmacKey();
    const legacyKey = this.getMasterKey();
    const method = methodOverride ?? (challenge.method === 'TOTP' ? 'TOTP' : 'EMAIL_OTP');

    // Validate requested method preconditions BEFORE claiming an attempt slot
    if (method === 'EMAIL_OTP' && (challenge.method !== 'EMAIL_OTP' || !challenge.otpHash)) {
      throw new BadRequestException('Email OTP is not active for this verification step.');
    }
    if (method === 'TOTP' && !settings.allowTotp) {
      throw new ForbiddenException('Authenticator app verification is disabled by policy.');
    }

    // Atomically claim an attempt slot BEFORE verification (prevents TOCTOU parallel brute-force)
    const claimed = await this.prisma.authenticationChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: challenge.maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) {
      throw new HttpException(
        'Too many invalid verification attempts. Please sign in again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const nextAttempts = challenge.attempts + 1;

    let verified = false;
    let usedRecoveryCodeId: string | null = null;
    let authMethod = 'password_email_otp';

    if (method === 'EMAIL_OTP' && challenge.otpHash) {
      verified =
        verifyOtpHash(code, challenge.id, challenge.otpHash, otpKey) ||
        verifyOtpHash(code, challenge.id, challenge.otpHash, legacyKey);
      authMethod = 'password_email_otp';
    } else if (method === 'TOTP') {
      verified = await this.verifyUserTotp(challenge.user, code);
      authMethod = 'password_totp';
    } else if (method === 'RECOVERY_CODE') {
      const hash = hashRecoveryCode(code, recoveryKey);
      const legacyHash = hashRecoveryCode(code, legacyKey);
      const rc = await this.prisma.recoveryCode.findFirst({
        where: {
          userId: challenge.userId,
          codeHash: { in: [hash, legacyHash] },
          usedAt: null,
        },
      });
      if (rc) {
        verified = true;
        usedRecoveryCodeId = rc.id;
        authMethod = 'password_recovery_code';
      }
    }

    if (!verified) {
      const exhausted = nextAttempts >= challenge.maxAttempts;
      if (exhausted) {
        await this.prisma.authenticationChallenge.updateMany({
          where: { id: challenge.id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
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
        `Invalid verification code. ${Math.max(0, challenge.maxAttempts - nextAttempts)} attempt(s) remaining.`,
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
    const otpHash = hashOtp(otpCode, challenge.id, this.getOtpHmacKey());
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

    // Replace OTP hash and extend expiry without granting unlimited cumulative attempt resets
    await this.prisma.authenticationChallenge.update({
      where: { id: challenge.id },
      data: {
        method: 'EMAIL_OTP',
        purpose: 'LOGIN_EMAIL_OTP',
        otpHash,
        resendCount: { increment: 1 },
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
      where: { userId: user.id, purpose: 'EMAIL_OWNERSHIP', verifiedAt: null },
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
    const pepper = this.getOtpHmacKey();

    await this.prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, purpose: 'EMAIL_OWNERSHIP', verifiedAt: null },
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
      await this.issueEmailVerificationOtpInternal(user, settings, meta).catch(() => undefined);
    }
    return {
      message: 'If an unverified account exists for that email address, a verification code has been sent.',
    };
  }

  async verifyEmailOwnershipOtp(email: string, code: string, meta: RequestMeta) {
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.adminUser.findUnique({ where: { email: normalized } });
    if (!user) {
      throw new BadRequestException('Invalid or expired email verification code.');
    }

    const activeToken = await this.prisma.emailVerificationToken.findFirst({
      where: { userId: user.id, purpose: 'EMAIL_OWNERSHIP', verifiedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!activeToken || activeToken.expiresAt <= new Date()) {
      throw new BadRequestException('Invalid or expired email verification code.');
    }

    const claimed = await this.prisma.emailVerificationToken.updateMany({
      where: {
        id: activeToken.id,
        purpose: 'EMAIL_OWNERSHIP',
        verifiedAt: null,
        expiresAt: { gt: new Date() },
        attempts: { lt: activeToken.maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) {
      throw new HttpException('Maximum attempts exceeded. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const valid =
      verifyOtpHash(code, activeToken.id, activeToken.otpHash, this.getOtpHmacKey()) ||
      verifyOtpHash(code, activeToken.id, activeToken.otpHash, this.getMasterKey());
    if (!valid) {
      throw new BadRequestException('Invalid or expired email verification code.');
    }

    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.updateMany({
        where: { id: activeToken.id, verifiedAt: null },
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
      user.accountStatus !== 'SUSPENDED' &&
      user.accountStatus !== 'DEACTIVATED'
    ) {
      const recent = await this.prisma.passwordResetToken.findFirst({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
      });
      const withinCooldown =
        recent &&
        Date.now() - recent.createdAt.getTime() < settings.otpResendCooldownSeconds * 1000;
      const sentLastHour = await this.prisma.passwordResetToken.count({
        where: {
          userId: user.id,
          createdAt: { gte: new Date(Date.now() - 60 * 60_000) },
        },
      });

      if (!withinCooldown && sentLastHour < 5) {
        const otpCode = generateNumericOtp(this.getOtpLength());
        const expiresAt = new Date(Date.now() + 10 * 60_000);
        // Include unique random salt prefix per token while verifying via record.id
        const tempTokenHash = `pending:${generateOpaqueToken(24)}`;
        const createdToken = await this.prisma.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash: tempTokenHash,
            purpose: 'PASSWORD_RESET_OTP',
            ipAddress: meta.ipAddress,
            expiresAt,
          },
        });
        const finalHash = hashOtp(otpCode, createdToken.id, this.getOtpHmacKey());
        await this.prisma.passwordResetToken.update({
          where: { id: createdToken.id },
          data: { tokenHash: finalHash },
        });

        const adminUrl = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
        const resetUrl = `${adminUrl}/reset-password?email=${encodeURIComponent(user.email)}`;
        const delivery = await this.mailer.sendPasswordResetOtp(user.email, {
          userName: user.fullName,
          otpCode,
          expiryMinutes: 10,
          resetUrl,
          ipAddress: meta.ipAddress,
        });

        if (delivery.sent) {
          // Only invalidate older unused reset tokens once the new email actually delivered
          await this.prisma.passwordResetToken.updateMany({
            where: { userId: user.id, id: { not: createdToken.id }, usedAt: null },
            data: { usedAt: new Date() },
          });
        } else {
          await this.prisma.passwordResetToken
            .delete({ where: { id: createdToken.id } })
            .catch(() => undefined);
        }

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
      }
    }

    return {
      message:
        'If an active account exists for that email address, a 6-digit password reset code has been sent.',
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

      const claimed = await this.prisma.passwordResetToken.updateMany({
        where: {
          id: candidateRecord.id,
          usedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: settings.otpMaxAttempts },
        },
        data: { attempts: { increment: 1 } },
      });
      if (claimed.count !== 1) {
        throw new HttpException('Maximum reset attempts exceeded. Request a new code.', HttpStatus.TOO_MANY_REQUESTS);
      }

      const matched =
        verifyOtpHash(rawToken, candidateRecord.id, candidateRecord.tokenHash, this.getOtpHmacKey()) ||
        verifyOtpHash(rawToken, user.id, candidateRecord.tokenHash, this.getMasterKey());
      if (!matched) {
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

    if (
      !resetRecord.user.isActive ||
      resetRecord.user.accountStatus === 'SUSPENDED' ||
      resetRecord.user.accountStatus === 'DEACTIVATED'
    ) {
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

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: resetRecord.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException('Password reset code has already been used.');
      }
      await tx.passwordHistory.create({
        data: { userId: resetRecord.userId, passwordHash: resetRecord.user.passwordHash! },
      });
      await tx.adminUser.update({
        where: { id: resetRecord.userId },
        data: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
          ...(resetRecord.user.accountStatus === 'LOCKED' ? { accountStatus: 'ACTIVE' } : {}),
        },
      });
      await tx.session.updateMany({
        where: { userId: resetRecord.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.authenticationChallenge.updateMany({
        where: { userId: resetRecord.userId, consumedAt: null },
        data: { consumedAt: new Date() },
      });
    });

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
      this.prisma.authenticationChallenge.updateMany({
        where: { userId: admin.id, consumedAt: null },
        data: { consumedAt: new Date() },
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
    const enc = encryptSecret(secret, this.getTotpAesKey());
    const issuer = this.config.get<string>('APP_NAME')?.trim() || 'XIERF Dashboard';

    const existingMethod = await this.prisma.mfaMethod.findUnique({
      where: { userId_methodType: { userId: admin.id, methodType: 'TOTP' } },
    });

    if (existingMethod?.isEnabled || admin.twoFactorEnabled) {
      // Do NOT overwrite an already-enabled live TOTP secret before confirmation!
      // Stage pending secret inside an MFA_ENROLLMENT challenge.
      await this.prisma.authenticationChallenge.updateMany({
        where: { userId: admin.id, purpose: 'MFA_ENROLLMENT', consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await this.prisma.authenticationChallenge.create({
        data: {
          userId: admin.id,
          challengeHash: sha256Hex(generateOpaqueToken(32)),
          otpHash: enc,
          purpose: 'MFA_ENROLLMENT',
          method: 'TOTP',
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
    } else {
      await this.prisma.mfaMethod.upsert({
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
      });
    }

    return {
      secret,
      otpAuthUri: buildOtpAuthUri(admin.email, secret, issuer),
    };
  }

  async enableTotp(admin: RequestAdminContext, code: string, meta: RequestMeta) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: admin.id } });
    const pendingEnrollment = await this.prisma.authenticationChallenge.findFirst({
      where: {
        userId: admin.id,
        purpose: 'MFA_ENROLLMENT',
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    const methodRow = await this.prisma.mfaMethod.findUnique({
      where: { userId_methodType: { userId: admin.id, methodType: 'TOTP' } },
    });
    const enc =
      pendingEnrollment?.otpHash ?? methodRow?.encryptedSecret ?? user.twoFactorSecretEnc;
    if (!enc) {
      throw new BadRequestException('Two-factor setup has not been initiated.');
    }
    const secret = decryptSecret(enc, this.getTotpAesKey(), this.getMasterKey());
    const step = verifyTotpCodeWithStep(secret, code);
    if (step === null) {
      throw new BadRequestException('Invalid verification code. Check your device clock and try again.');
    }

    const existingRecovery = await this.countUnusedRecoveryCodes(admin.id);
    const generatedCodes = existingRecovery === 0 ? generateRecoveryCodes(10) : [];
    const pepper = this.getRecoveryHmacKey();

    await this.prisma.$transaction(async (tx) => {
      if (pendingEnrollment) {
        await tx.authenticationChallenge.updateMany({
          where: { userId: admin.id, purpose: 'MFA_ENROLLMENT', consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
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
          encryptedSecret: enc,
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

  async disableTotp(
    admin: RequestAdminContext,
    currentPassword: string | undefined,
    meta: RequestMeta,
    totpCode?: string,
  ) {
    const settings = await this.getSecuritySettings();
    const user = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      include: { mfaMethods: true },
    });
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      if (!totpCode || !(await this.verifyUserTotp(user, totpCode))) {
        throw new UnauthorizedException(
          'Enter a current 6-digit code from your authenticator app to disable TOTP on this passwordless account.',
        );
      }
    } else {
      if (!currentPassword || !(await this.verifyPassword(user.passwordHash, currentPassword))) {
        throw new UnauthorizedException('Incorrect password');
      }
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

  async regenerateRecoveryCodes(
    admin: RequestAdminContext,
    currentPassword: string | undefined,
    meta: RequestMeta,
    totpCode?: string,
  ) {
    const user = await this.prisma.adminUser.findUniqueOrThrow({
      where: { id: admin.id },
      include: { mfaMethods: true },
    });
    if (user.authenticationPolicy === 'EMAIL_OTP_ONLY' || !user.passwordHash) {
      const hasTotp = user.mfaMethods.some((m) => m.methodType === 'TOTP' && m.isEnabled);
      if (hasTotp && (!totpCode || !(await this.verifyUserTotp(user, totpCode)))) {
        throw new UnauthorizedException(
          'Enter a current 6-digit code from your authenticator app to regenerate recovery codes.',
        );
      }
    } else {
      if (!currentPassword || !(await this.verifyPassword(user.passwordHash, currentPassword))) {
        throw new UnauthorizedException('Incorrect password');
      }
    }
    const codes = generateRecoveryCodes(10);
    const pepper = this.getRecoveryHmacKey();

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
