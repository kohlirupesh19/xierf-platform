import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { isDevAuthDisabled } from './auth/guards';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const config = app.get(ConfigService);
  const port = Number(config.get<string>('PORT') || 4000);
  const host = config.get<string>('HOST') || '0.0.0.0';
  const nodeEnv = (config.get<string>('NODE_ENV') || process.env.NODE_ENV || 'development').toLowerCase();
  const isNonDev = nodeEnv !== 'development' && nodeEnv !== 'test';
  const rawDevBypass = (config.get<string>('DEV_DISABLE_AUTH') || process.env.DEV_DISABLE_AUTH || '').toLowerCase();

  if (rawDevBypass === 'true' && nodeEnv !== 'development') {
    throw new Error(
      `FATAL: DEV_DISABLE_AUTH=true is strictly forbidden when NODE_ENV="${nodeEnv}".`,
    );
  }

  app.setGlobalPrefix('api');

  // Express proxy trust (important behind Nginx / Render / Cloudflare for Secure cookies & IP logging)
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance();
  const trustProxyRaw = config.get<string>('TRUST_PROXY_HOPS');
  const trustProxyHops =
    trustProxyRaw !== undefined && trustProxyRaw !== ''
      ? Math.max(0, Number(trustProxyRaw) || 0)
      : isNonDev
        ? 1
        : 0;
  if (trustProxyHops > 0) {
    instance.set('trust proxy', trustProxyHops);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false, // API serves JSON/PDFs; HTML apps set strict CSP
      hsts: isNonDev ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );

  app.use(cookieParser());
  // Sign-in and registration are open to everyone and only ever send small forms.
  app.use('/api/auth', express.json({ limit: '64kb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const corsRaw =
    config.get<string>('CORS_ALLOWED_ORIGINS') || 'http://localhost:3000,http://localhost:3001';
  const allowedOrigins = new Set(
    corsRaw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );

  const devBypassActive = isDevAuthDisabled(config);
  const allowedHeaders = [
    'Content-Type',
    'Authorization',
    'X-CSRF-Token',
    'X-Emergency-Intervention',
    ...(devBypassActive ? ['X-Dev-Portal-Role'] : []),
  ];

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) return callback(null, true); // server-to-server / curl / SSR
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error(`Origin ${origin} is not allowed by CORS`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders,
    exposedHeaders: ['Content-Disposition'],
  });

  app.enableShutdownHooks();

  await app.listen(port, host);
  logger.log(`IJFMA API running at http://${host}:${port}/api`);
}

bootstrap().catch((err) => {
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
