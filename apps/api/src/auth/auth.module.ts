import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from './guards';
import { PortalAuthController } from './portal.controller';
import { PortalAuthService } from './portal.service';

@Module({
  controllers: [AuthController, PortalAuthController],
  providers: [AuthService, PortalAuthService, SessionAuthGuard, CsrfGuard, PermissionsGuard],
  exports: [AuthService, PortalAuthService, SessionAuthGuard, CsrfGuard, PermissionsGuard],
})
export class AuthModule {}
