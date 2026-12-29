import { Injectable, Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from './auth/guards';
import { getClientIp } from './common/decorators';
import { GlobalExceptionFilter } from './common/http';
import { rejectMalformedRequest } from './common/request-hygiene';
import { EditorialModule } from './editorial/editorial.module';
import { HealthController } from './health.controller';
import { MailerModule } from './mailer/mailer.module';
import { PrismaModule } from './prisma/prisma.module';
import { PublicModule } from './public/public.module';
import { RevalidationModule } from './revalidation/revalidation.module';
import { StorageModule } from './storage/storage.module';
import { SupervisoryModule } from './supervisory/supervisory.module';

@Injectable()
export class ProxyAwareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, unknown>): Promise<string> {
    return getClientIp(req as unknown as Request) || 'unknown';
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit:
          (process.env.NODE_ENV || 'development').toLowerCase() !== 'development' ? 600 : 2000,
      },
    ]),
    PrismaModule,
    AuditModule,
    StorageModule,
    MailerModule,
    RevalidationModule,
    SupervisoryModule,
    AuthModule,
    EditorialModule,
    PublicModule,
    AdminModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_GUARD, useClass: ProxyAwareThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(rejectMalformedRequest).forRoutes('{*path}');
  }
}
