import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const config = app.get(ConfigService);
  const port = Number(config.get<string>('PORT') || 4000);
  const host = config.get<string>('HOST') || '0.0.0.0';
  const isProd = config.get<string>('NODE_ENV') === 'production';

  app.setGlobalPrefix('api');

  // Express proxy trust (important behind Nginx / Render / Cloudflare for Secure cookies & IP logging)
  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance();
  if (isProd) {
    instance.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false, // API serves JSON/PDFs; HTML apps set strict CSP
      hsts: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  const corsRaw = config.get<string>('CORS_ALLOWED_ORIGINS') || 'http://localhost:3000,http://localhost:3001';
  const allowedOrigins = new Set(
    corsRaw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  );

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true); // server-to-server / curl / SSR
      if (allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error(`Origin ${origin} is not allowed by CORS`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Dev-Portal-Role', 'X-Emergency-Intervention'],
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
