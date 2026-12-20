import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UsePipes,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from '@ijfma/validation';
import {
  CurrentAdmin,
  Public,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { AuthService } from './auth.service';

const totpCodeSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit code'),
});

const disableTotpSchema = z.object({
  currentPassword: z.string().min(1),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(loginSchema))
  async login(
    @Body() body: { email: string; password: string; totpCode?: string },
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (this.config.get<string>('LEGACY_LOGIN_ENABLED') === 'false') {
      throw new ForbiddenException(
        'Password login is disabled. Sign in with authentik SSO (Email OTP MFA).',
      );
    }

    const result = await this.authService.login(body.email, body.password, body.totpCode, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });

    if (result.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }

    const { cookieName, options } = this.authService.getCookieConfig();
    res.cookie(cookieName, result.sessionToken, options);
    return {
      requiresTwoFactor: false,
      csrfToken: result.csrfToken,
      expiresAt: result.expiresAt,
      user: result.user,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentAdmin() admin: RequestAdminContext,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(admin, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
    const { cookieName, options } = this.authService.getCookieConfig();
    res.clearCookie(cookieName, { ...options, maxAge: undefined });
    res.setHeader('Clear-Site-Data', '"cookies", "storage"');
    return { message: 'Logged out successfully' };
  }

  @Get('me')
  me(@CurrentAdmin() admin: RequestAdminContext) {
    return {
      user: {
        id: admin.id,
        email: admin.email,
        fullName: admin.fullName,
        isActive: admin.isActive,
        twoFactorEnabled: admin.twoFactorEnabled,
        roles: admin.roles,
        permissions: admin.permissions,
        lastLoginAt: admin.lastLoginAt,
      },
      csrfToken: admin.csrfToken,
    };
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(forgotPasswordSchema))
  forgotPassword(@Body() body: { email: string }, @Req() req: Request) {
    return this.authService.requestPasswordReset(body.email, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(resetPasswordSchema))
  resetPassword(
    @Body() body: { token: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.resetPassword(body.token, body.newPassword, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(changePasswordSchema))
  changePassword(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword: string; newPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.changePassword(admin, body.currentPassword, body.newPassword, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Post('totp/setup')
  setupTotp(@CurrentAdmin() admin: RequestAdminContext) {
    return this.authService.setupTotp(admin);
  }

  @Post('totp/enable')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(totpCodeSchema))
  enableTotp(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { code: string },
    @Req() req: Request,
  ) {
    return this.authService.enableTotp(admin, body.code, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }

  @Post('totp/disable')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(disableTotpSchema))
  disableTotp(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body() body: { currentPassword: string },
    @Req() req: Request,
  ) {
    return this.authService.disableTotp(admin, body.currentPassword, {
      ipAddress: getClientIp(req),
      userAgent: req.headers['user-agent'] ?? null,
    });
  }
}
