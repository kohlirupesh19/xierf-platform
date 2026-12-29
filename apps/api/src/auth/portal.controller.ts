import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UsePipes,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  acceptInvitationSchema,
  selfRegisterSchema,
  updateProfileSchema,
  usernameRecoveryRequestSchema,
  usernameRecoveryVerifySchema,
} from '@ijfma/validation';
import {
  CurrentAdmin,
  Public,
  getClientIp,
  type RequestAdminContext,
} from '../common/decorators';
import { ZodValidationPipe } from '../common/http';
import { PortalAuthService } from './portal.service';

@Controller('auth')
export class PortalAuthController {
  constructor(private readonly portal: PortalAuthService) {}

  private meta(req: Request) {
    return { ipAddress: getClientIp(req), userAgent: req.headers['user-agent'] ?? null };
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ZodValidationPipe(selfRegisterSchema))
  register(
    @Body()
    body: {
      role: 'AUTHOR' | 'REVIEWER';
      fullName: string;
      email: string;
      username?: string | null;
      password: string;
      institution?: string | null;
      department?: string | null;
      country?: string | null;
      researchInterests?: string[];
      subjectAreas?: string[];
      orcid?: string | null;
      termsAccepted: true;
    },
    @Req() req: Request,
  ) {
    return this.portal.selfRegister(body, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @Get('invitations/preview')
  previewInvitation(@Query('token') token: string) {
    return this.portal.previewInvitation(token || '');
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('invitations/accept')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(acceptInvitationSchema))
  acceptInvitation(
    @Body()
    body: {
      token: string;
      password?: string | null;
      username?: string | null;
      institution?: string | null;
      country?: string | null;
      orcid?: string | null;
    },
    @Req() req: Request,
  ) {
    return this.portal.acceptInvitation(body, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('username/recover')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(usernameRecoveryRequestSchema))
  recoverUsername(@Body() body: { email: string }, @Req() req: Request) {
    return this.portal.requestUsernameRecovery(body.email, this.meta(req));
  }

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
  @Post('username/verify')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ZodValidationPipe(usernameRecoveryVerifySchema))
  verifyRecoverUsername(@Body() body: { email: string; code: string }, @Req() req: Request) {
    return this.portal.verifyUsernameRecovery(body.email, body.code, this.meta(req));
  }

  @Get('workspaces')
  workspaces(@CurrentAdmin() admin: RequestAdminContext) {
    return this.portal.getMyWorkspaces(admin);
  }

  @Get('profile')
  profile(@CurrentAdmin() admin: RequestAdminContext) {
    return this.portal.getMyProfile(admin);
  }

  @Patch('profile')
  @UsePipes(new ZodValidationPipe(updateProfileSchema))
  updateProfile(
    @CurrentAdmin() admin: RequestAdminContext,
    @Body()
    body: {
      fullName?: string;
      institution?: string | null;
      department?: string | null;
      country?: string | null;
      biography?: string | null;
      researchInterests?: string[];
      subjectAreas?: string[];
      orcid?: string | null;
      reviewerAvailable?: boolean;
      maxActiveReviews?: number;
    },
  ) {
    return this.portal.updateMyProfile(admin, body);
  }

  @Get('notifications')
  notifications(@CurrentAdmin() admin: RequestAdminContext) {
    return this.portal.listMyNotifications(admin);
  }

  @Post('notifications/:id/read')
  @HttpCode(HttpStatus.OK)
  markRead(@CurrentAdmin() admin: RequestAdminContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.portal.markNotificationRead(admin, id);
  }
}
