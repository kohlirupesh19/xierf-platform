import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AdminModule } from './admin/admin.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CsrfGuard, PermissionsGuard, SessionAuthGuard } from './auth/guards';
import { EditorialModule } from './editorial/editorial.module';
import { GlobalExceptionFilter } from './common/http';
import { HealthController } from './health.controller';
import { MailerModule } from './mailer/mailer.module';
import { PrismaModule } from './prisma/prisma.module';
import { PublicModule } from './public/public.module';
import { RevalidationModule } from './revalidation/revalidation.module';
import { StorageModule } from './storage/storage.module';
import { SupervisoryModule } from './supervisory/supervisory.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: process.env.NODE_ENV === 'production' ? 300 : 2000,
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
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionAuthGuard },
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule {}
