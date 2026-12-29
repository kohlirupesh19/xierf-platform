/**
 * Runs the real API over HTTP against a throwaway PostgreSQL database for the integration tests.
 *
 * TEST_DATABASE_URL must point at a migrated and seeded database whose name contains "test"; the tests write
 * fixtures, so they refuse to run against anything else and are skipped when it is not set.
 */
import 'reflect-metadata';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';

export const databaseUrl = process.env.TEST_DATABASE_URL;
if (databaseUrl && !new URL(databaseUrl).pathname.includes('test')) {
  throw new Error('TEST_DATABASE_URL must name a throwaway database whose name contains "test".');
}

/** Pass to `describe` so these suites are skipped without a database. */
export const skipWithoutDatabase = databaseUrl ? false : 'TEST_DATABASE_URL is not set';

export const PDF = '%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF';

export interface Client {
  id: string;
  email: string;
  call: (method: string, url: string, body?: unknown) => Promise<{ status: number; body: any; headers: Headers }>;
  upload: (url: string, bytes: string, fileName: string) => Promise<{ status: number; body: any }>;
}

export interface TestJournal {
  id: string;
  slug: string;
}

export interface Harness {
  app: INestApplication;
  prisma: PrismaClient;
  base: string;
  createJournal: (tag: string, visible?: boolean) => Promise<TestJournal>;
  signIn: (tag: string, globalRole: string, journalRoles?: Record<string, string>) => Promise<Client>;
  getPublic: (url: string) => Promise<any>;
  close: () => Promise<void>;
}

export function assertOk(response: { status: number; body: unknown }): void {
  assert.equal(response.status >= 200 && response.status < 300, true, `${response.status} ${JSON.stringify(response.body)}`);
}

async function readBody(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** `run` makes names unique, because the test files share one database. */
export async function startHarness(run: string): Promise<Harness> {
  const storageDir = mkdtempSync(path.join(os.tmpdir(), 'xierf-test-'));
  Object.assign(process.env, {
    DATABASE_URL: databaseUrl,
    NODE_ENV: 'test',
    LOCAL_STORAGE_DIR: storageDir,
    STORAGE_PROVIDER: 'local',
    ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
    SESSION_COOKIE_NAME: 'ijfma_session',
    DEV_DISABLE_AUTH: 'false',
    // Never send real mail or call a real website from tests.
    SMTP_HOST: '',
    WEBSITE_REVALIDATE_URL: '',
  });
  const [{ NestFactory }, { AppModule }, { PrismaService }] = await Promise.all([
    import('@nestjs/core'),
    import('../app.module'),
    import('../prisma/prisma.module'),
  ]);
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  await app.listen(0, '127.0.0.1');
  const base = `${await app.getUrl()}/api`;
  const prisma: PrismaClient = app.get(PrismaService);

  async function createJournal(tag: string, visible = true): Promise<TestJournal> {
    return prisma.journal.create({
      data: {
        name: `Journal ${tag} ${run}`,
        acronym: `${tag}${run}`.toUpperCase(),
        standardAbbreviation: `J. ${tag}. ${run}`,
        slug: `${tag}-${run}`.toLowerCase(),
        issnOnline: '1234-5678',
        peerReviewModel: 'Double-blind peer review',
        status: visible ? 'ACTIVE' : 'DRAFT',
        isPublic: visible,
      },
      select: { id: true, slug: true },
    });
  }

  async function signIn(tag: string, globalRole: string, journalRoles: Record<string, string> = {}): Promise<Client> {
    const roleId = async (name: string) => (await prisma.role.findUniqueOrThrow({ where: { name } })).id;
    const user = await prisma.adminUser.create({
      data: {
        email: `${tag}-${run}@example.org`,
        fullName: `Person ${tag}`,
        accountStatus: 'ACTIVE',
        approvalStatus: 'APPROVED',
        twoFactorEnabled: true,
        isReviewerEligible: globalRole === 'REVIEWER',
        userRoles: { create: { roleId: await roleId(globalRole) } },
      },
    });
    for (const [journalId, role] of Object.entries(journalRoles)) {
      await prisma.userJournalAssignment.create({
        data: { userId: user.id, journalId, roleId: await roleId(role) },
      });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(16).toString('hex');
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: crypto.createHash('sha256').update(token).digest('hex'),
        csrfToken,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const auth = { Cookie: `ijfma_session=${token}`, 'X-CSRF-Token': csrfToken };
    return {
      id: user.id,
      email: user.email,
      call: async (method, url, body) => {
        const res = await fetch(`${base}${url}`, {
          method,
          headers: { ...auth, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: res.status, body: await readBody(res), headers: res.headers };
      },
      upload: async (url, bytes, fileName) => {
        const form = new FormData();
        form.append('file', new Blob([bytes]), fileName);
        const res = await fetch(`${base}${url}`, { method: 'POST', headers: auth, body: form });
        return { status: res.status, body: await readBody(res) };
      },
    };
  }

  return {
    app,
    prisma,
    base,
    createJournal,
    signIn,
    getPublic: async (url) => (await fetch(`${base}/public${url}`)).json(),
    close: async () => {
      await app.close();
      rmSync(storageDir, { recursive: true, force: true });
    },
  };
}
