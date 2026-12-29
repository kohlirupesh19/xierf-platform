import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UsePipes,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaDisableSchema,
  resendChallengeOtpSchema,
  resetPasswordSchema,
  sendEmailVerificationSchema,
  verifyChallengeOtpSchema,
  verifyEmailOtpSchema,
} from '@ijfma/validation';
import {
  CurrentAdmin,
  Public,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { AuthService, CHALLENGE_COOKIE_NAME } from './auth.service';

const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit code'),
});

const currentPasswordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  totpCode: z.string().trim().regex(/^\d{6}$/).optional(),
});

const switchMethodSchema = z.object({
  method: z.enum(['EMAIL_OTP', 'TOTP']),
});

const revokeAllSchema = z.object({
  includeCurrent: z.boolean().optional().default(false),
});

const superAdminOtpRequestSchema = z.object({
  email: z.string().trim().email('Enter a valid email address').toLowerCase(),
});

const superAdminOtpVerifySchema = z.object({
  challengeId: z.string().uuid().optional(),
  code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
});

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private meta(req: Request) {
    return {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    };
  }

  @Public()
  @Get('status')
  status() {
    return this.authService.getAuthStatusPublic();
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(loginSchema))
  async login(
    @Body()
    body: {
      identifier?: string;
      email?: string;
      password: string;
      rememberMe?: boolean;
      totpCode?: string;
    },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const identifier = (body.identifier || body.email || '').trim();
    const result = await this.authService.login(
      identifier,
      body.password,
      Boolean(body.rememberMe),
      body.totpCode,
      this.meta(req),
    );

    if ('requiresEmailVerification' in result && result.requiresEmailVerification) {
      return result;
    }

    if (result.requiresMfa) {
      const cfg = this.authService.getCookieConfig();
      res.cookie(
        CHALLENGE_COOKIE_NAME,
        result.challengeToken,
        cfg.challengeOptions(result.expiresInSeconds * 1000),
      );
      return {
        requiresMfa: true,
        requiresTwoFactor: true,
        challengeId: result.challengeId,
        method: result.method,
        availableMethods: result.availableMethods,
        maskedEmail: result.maskedEmail,
        expiresInSeconds: result.expiresInSeconds,
        resendCooldownSeconds: result.resendCooldownSeconds,
        recoveryCodesAvailable: result.recoveryCodesAvailable,
        notice: 'notice' in result ? result.notice : undefined,
      };
    }

    const { cookieName, options } = this.authService.getCookieConfig(result.rememberMe);
    res.clearCookie(CHALLENGE_COOKIE_NAME, { path: '/' });
    res.cookie(cookieName, result.sessionToken, options);
    return {
      requiresMfa: false,
      requiresTwoFactor: false,
      csrfToken: result.csrfToken,
      expiresAt: result.expiresAt,
      user: result.user,
    };
  }

  @Public()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('super-admin/request-otp')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(superAdminOtpRequestSchema))
  async requestSuperAdminOtp(
    @Body() body: { email: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const existingRaw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    const result = await this.authService.requestSuperAdminOtp(
      body.email,
      this.meta(req),
      typeof existingRaw === 'string' ? existingRaw : undefined,
    );
    if (result.challengeToken) {
      const cfg = this.authService.getCookieConfig();
      res.cookie(
        CHALLENGE_COOKIE_NAME,
        result.challengeToken,
        cfg.challengeOptions(result.expiresInSeconds * 1000),
      );
    }
    return {
      sent: result.sent,
      challengeId: result.challengeId,
      maskedEmail: result.maskedEmail,
      expiresInSeconds: result.expiresInSeconds,
      resendCooldownSeconds: result.resendCooldownSeconds,
      message: result.message,
    };
  }

  @Public()
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @Post('super-admin/verify-otp')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(superAdminOtpVerifySchema))
  async verifySuperAdminOtp(
    @Body() body: { challengeId?: string; code: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    const session = await this.authService.verifySuperAdminOtp(
      typeof raw === 'string' ? raw : undefined,
      body.code,
      body.challengeId,
      this.meta(req),
    );
    const { cookieName, options } = this.authService.getCookieConfig(false);
    res.clearCookie(CHALLENGE_COOKIE_NAME, { path: '/' });
    res.cookie(cookieName, session.sessionToken, options);
    return {
      verified: true,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      user: session.user,
    };
  }

  @Public()
  @Get('challenge')
  async getChallenge(@Req() req: Request) {
    const raw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    return this.authService.getChallengeStatus(typeof raw === 'string' ? raw : undefined);
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('verify-email-otp')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(verifyChallengeOtpSchema))
  async verifyEmailOtp(
    @Body() body: { challengeId?: string; code: string; method?: 'EMAIL_OTP' | 'TOTP' | 'RECOVERY_CODE' },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const raw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    const session = await this.authService.verifyChallengeOtp(
      typeof raw === 'string' ? raw : undefined,
      body.code,
      body.method,
      body.challengeId,
      this.meta(req),
    );
    const { cookieName, options } = this.authService.getCookieConfig(session.rememberMe);
    res.clearCookie(CHALLENGE_COOKIE_NAME, { path: '/' });
    res.cookie(cookieName, session.sessionToken, options);
    return {
      verified: true,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      user: session.user,
    };
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(verifyChallengeOtpSchema))
  verifyMfa(
    @Body() body: { challengeId?: string; code: string; method?: 'EMAIL_OTP' | 'TOTP' | 'RECOVERY_CODE' },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.verifyEmailOtp(body, req, res);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('resend-email-otp')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(resendChallengeOtpSchema))
  async resendEmailOtp(@Body() body: { challengeId?: string }, @Req() req: Request) {
    const raw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    return this.authService.resendChallengeOtp(
      typeof raw === 'string' ? raw : undefined,
      body.challengeId,
      this.meta(req),
    );
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('mfa/switch-method')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(switchMethodSchema))
  switchChallengeMethod(@Body() body: { method: 'EMAIL_OTP' | 'TOTP' }, @Req() req: Request) {
    const raw = req.cookies?.[CHALLENGE_COOKIE_NAME];
    return this.authService.switchChallengeMethod(
      typeof raw === 'string' ? raw : undefined,
      body.method,
      this.meta(req),
    );
  }

  @Public()
  @Post('challenge/cancel')
  @HttpCode(HttpStatus.OK)
  cancelChallenge(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(CHALLENGE_COOKIE_NAME, { path: '/' });
    return { cancelled: true };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(admin, this.meta(req));
    const { cookieName, options } = this.authService.getCookieConfig();
    res.clearCookie(cookieName, { ...options, maxAge: undefined });
    res.clearCookie(CHALLENGE_COOKIE_NAME, { path: '/' });
    res.setHeader('Clear-Site-Data', '"cookies", "storage"');
    return { message: 'Logged out successfully' };
  }

  @Get('me')
  me(@CurrentAdmin() admin: RequestAdminContext) {
    return {
      user: {
        id: admin.id,
        email: admin.email,
        username: admin.username,
        fullName: admin.fullName,
        authenticationPolicy: admin.authenticationPolicy,
        isProtectedAccount: admin.isProtectedAccount,
        isActive: admin.isActive,
        emailVerified: admin.emailVerified,
        accountStatus: admin.accountStatus,
        preferredMfaMethod: admin.preferredMfaMethod,
        mustChangePassword: admin.mustChangePassword,
        requireMfaReenroll: admin.requireMfaReenroll,
        twoFactorEnabled: admin.twoFactorEnabled,
        mfaRequired: admin.mfaRequired,
        roles: admin.roles,
        permissions: admin.permissions,
        assignedJournalIds: admin.assignedJournalIds ?? [],
        journalRoles: admin.journalRoles ?? {},
        taskScopes: admin.taskScopes ?? {},
        sessionIdleMinutes: admin.sessionIdleMinutes,
        lastLoginAt: admin.lastLoginAt,
      },
      csrfToken: admin.csrfToken,
    };
  }

  // --- Email Verification (independent of login MFA) ---

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('email/send-verification')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(sendEmailVerificationSchema))
  sendEmailVerification(@Body() body: { email?: string }, @Req() req: Request) {
    if (!body.email) {
      return { message: 'Email address is required.' };
    }
    return this.authService.sendEmailVerification(body.email, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('email/resend')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(sendEmailVerificationSchema))
  resendEmailVerification(@Body() body: { email?: string }, @Req() req: Request) {
    return this.sendEmailVerification(body, req);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('email/verify')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(verifyEmailOtpSchema))
  verifyEmail(@Body() body: { email: string; code: string }, @Req() req: Request) {
    return this.authService.verifyEmailOwnershipOtp(body.email, body.code, this.meta(req));
  }

  // --- Password Management ---

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(forgotPasswordSchema))
  passwordForgot(@Body() body: { email: string }, @Req() req: Request) {
    return this.authService.requestPasswordReset(body.email, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(forgotPasswordSchema))
  forgotPassword(@Body() body: { email: string }, @Req() req: Request) {
    return this.authService.requestPasswordReset(body.email, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(resetPasswordSchema))
  passwordReset(
    @Body() body: { token: string; email?: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.resetPassword(body.token, body.email, body.newPassword, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(resetPasswordSchema))
  resetPassword(
    @Body() body: { token: string; email?: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.resetPassword(body.token, body.email, body.newPassword, this.meta(req));
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(changePasswordSchema))
  passwordChange(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.changePassword(admin, body.currentPassword, body.newPassword, this.meta(req));
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(changePasswordSchema))
  changePassword(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.changePassword(admin, body.currentPassword, body.newPassword, this.meta(req));
  }

  // --- MFA Management ---

  @Get('mfa/status')
  mfaStatus(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.getMfaStatus(admin);
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('mfa/enroll')
  mfaEnroll(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.setupTotp(admin);
  }

  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @Post('totp/setup')
  setupTotp(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.setupTotp(admin);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(totpCodeSchema))
  mfaConfirm(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { code: string },
    @Req() req: Request,
  ) {
    return this.authService.enableTotp(admin, body.code, this.meta(req));
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('totp/enable')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(totpCodeSchema))
  enableTotp(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { code: string },
    @Req() req: Request,
  ) {
    return this.authService.enableTotp(admin, body.code, this.meta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('mfa/disable')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(mfaDisableSchema))
  mfaDisable(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword?: string; totpCode?: string },
    @Req() req: Request,
  ) {
    return this.authService.disableTotp(admin, body.currentPassword, this.meta(req), body.totpCode);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('totp/disable')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(mfaDisableSchema))
  disableTotp(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword?: string; totpCode?: string },
    @Req() req: Request,
  ) {
    return this.authService.disableTotp(admin, body.currentPassword, this.meta(req), body.totpCode);
  }

  @Post('mfa/preferred')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(switchMethodSchema))
  setPreferred(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { method: 'EMAIL_OTP' | 'TOTP' },
  ) {
    return this.authService.setPreferredMfaMethod(admin, body.method);
  }

  // --- Sessions & Security Activity ---

  @Get('sessions')
  listSessions(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.listSessions(admin);
  }

  @Delete('sessions/:id')
  revokeSession(
    @CurrentAdmin() admin: RequestAdminContext,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.authService.revokeSession(admin, id, this.meta(req));
  }

  @Post('sessions/revoke-all')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(revokeAllSchema))
  revokeAllSessions(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { includeCurrent?: boolean },
    @Req() req: Request,
  ) {
    return this.authService.revokeAllSessions(admin, Boolean(body.includeCurrent), this.meta(req));
  }

  @Get('security/activity')
  activity(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.getMySecurityActivity(admin);
  }

  @Get('security/devices')
  devices(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.getMyDevices(admin);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('security/recovery-codes/regenerate')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(currentPasswordSchema))
  regenerateRecoveryCodes(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword?: string; totpCode?: string },
    @Req() req: Request,
  ) {
    return this.authService.regenerateRecoveryCodes(
      admin,
      body.currentPassword,
      this.meta(req),
      body.totpCode,
    );
  }
}
