import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  CurrentAdmin,
  Public,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { AuthService } from './auth.service';
import { OIDC_TX_COOKIE_NAME, OidcService } from './oidc.service';

@Controller('auth/oidc')
export class OidcController {
  constructor(
    private readonly oidc: OidcService,
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Get('status')
  status() {
    return this.oidc.getPublicStatus();
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Get('login')
  async login(@Res() res: Response) {
    const { redirectUrl, txCookieValue, cookieSecure } = await this.oidc.buildAuthorizationRedirect();
    res.cookie(OIDC_TX_COOKIE_NAME, txCookieValue, {
      httpOnly: true,
      secure: cookieSecure,
      sameSite: 'lax',
      path: '/api/auth/oidc',
      maxAge: 10 * 60 * 1000,
    });
    res.redirect(302, redirectUrl);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('callback')
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const adminBase = (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '');
    const txCookieRaw = req.cookies?.[OIDC_TX_COOKIE_NAME] as string | undefined;

    res.clearCookie(OIDC_TX_COOKIE_NAME, { path: '/api/auth/oidc' });

    if (error) {
      res.redirect(302, `${adminBase}/login?oidc_error=${encodeURIComponent(error)}`);
      return;
    }

    try {
      const result = await this.oidc.handleCallback({
        code,
        state,
        txCookieRaw,
        ipAddress: getClientIp(req),
        userAgent: req.headers['user-agent'] ?? null,
      });

      const { cookieName, options } = this.authService.getCookieConfig();
      res.cookie(cookieName, result.sessionToken, options);
      res.redirect(302, `${adminBase}/`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Authentication failed';
      res.redirect(302, `${adminBase}/login?oidc_error=${encodeURIComponent(message)}`);
    }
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
    const endSessionUrl = await this.oidc.getLogoutUrl();
    return { message: 'Logged out successfully', endSessionUrl };
  }
}
