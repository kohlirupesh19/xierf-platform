import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from './guards';
import { OidcController } from './oidc.controller';
import { OidcService } from './oidc.service';

@Module({
  controllers: [AuthController, OidcController],
  providers: [AuthService, OidcService, SessionAuthGuard, CsrfGuard, PermissionsGuard],
  exports: [AuthService, OidcService, SessionAuthGuard, CsrfGuard, PermissionsGuard],
})
export class AuthModule {}
