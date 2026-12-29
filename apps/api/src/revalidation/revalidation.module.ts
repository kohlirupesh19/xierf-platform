import crypto from 'node:crypto';
import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.module';

export interface SyncEventRecord {
  eventId: string;
  eventType: string;
  paths: string[];
  tags: string[];
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  timestamp: string;
}

@Injectable()
export class RevalidationService {
  private readonly logger = new Logger(RevalidationService.name);
  private readonly history: SyncEventRecord[] = [];
  private lastSuccessAt: string | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  getStatus() {
    const url = this.config.get<string>('WEBSITE_REVALIDATE_URL');
    const secret = this.config.get<string>('REVALIDATE_SECRET');
    return {
      configured: Boolean(url && secret),
      webhookHost: url && URL.canParse(url) ? new URL(url).origin : null,
      lastSuccessAt: this.lastSuccessAt,
      failedCount: this.history.filter((e) => e.status === 'FAILED').length,
      recentEvents: [...this.history],
    };
  }

  private recordHistory(entry: SyncEventRecord) {
    this.history.unshift(entry);
    if (this.history.length > 50) {
      this.history.length = 50;
    }
    if (entry.status === 'SUCCESS') {
      this.lastSuccessAt = entry.timestamp;
    }
  }

  async revalidatePaths(
    paths: string[],
    tags: string[] = [],
    eventType = 'content.updated',
  ): Promise<boolean> {
    const eventId = crypto.randomUUID();
    const url = this.config.get<string>('WEBSITE_REVALIDATE_URL');
    const secret = this.config.get<string>('REVALIDATE_SECRET');
    const now = new Date().toISOString();

    if (!url || !secret) {
      this.logger.debug('Website revalidation webhook not configured; skipping.');
      this.recordHistory({
        eventId,
        eventType,
        paths,
        tags,
        status: 'SKIPPED',
        attempts: 0,
        httpStatus: null,
        error: 'WEBSITE_REVALIDATE_URL or REVALIDATE_SECRET not configured',
        timestamp: now,
      });
      return false;
    }

    const backoffMs = [0, 300, 1000];
    let lastHttpStatus: number | null = null;
    let lastError: string | null = null;

    for (let attempt = 0; attempt < backoffMs.length; attempt++) {
      if (backoffMs[attempt] > 0) {
        await new Promise((r) => setTimeout(r, backoffMs[attempt]));
      }
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-revalidate-secret': secret,
            'x-event-id': eventId,
          },
          body: JSON.stringify({ eventId, eventType, paths, tags }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        lastHttpStatus = res.status;

        if (res.ok) {
          this.recordHistory({
            eventId,
            eventType,
            paths,
            tags,
            status: 'SUCCESS',
            attempts: attempt + 1,
            httpStatus: res.status,
            error: null,
            timestamp: new Date().toISOString(),
          });
          void this.audit.log({
            action: 'sync.revalidation_succeeded',
            resourceType: 'revalidation',
            resourceId: eventId,
            outcome: 'SUCCESS',
            metadata: { eventType, pathCount: paths.length, attempts: attempt + 1 },
          });
          return true;
        }
        lastError = `HTTP ${res.status}`;
      } catch (err) {
        lastError = (err as Error).message;
      }
    }

    this.logger.warn(
      `Website revalidation (${eventType}) failed after ${backoffMs.length} attempts: ${lastError}`,
    );
    this.recordHistory({
      eventId,
      eventType,
      paths,
      tags,
      status: 'FAILED',
      attempts: backoffMs.length,
      httpStatus: lastHttpStatus,
      error: lastError,
      timestamp: new Date().toISOString(),
    });
    void this.audit.log({
      action: 'sync.revalidation_failed',
      resourceType: 'revalidation',
      resourceId: eventId,
      outcome: 'FAILURE',
      metadata: { eventType, error: lastError, httpStatus: lastHttpStatus },
    });
    return false;
  }

  async retryEvent(eventId: string): Promise<{ found: boolean; ok: boolean }> {
    const target = this.history.find((e) => e.eventId === eventId);
    if (!target) return { found: false, ok: false };
    const ok = await this.revalidatePaths(target.paths, target.tags, `${target.eventType}.retry`);
    return { found: true, ok };
  }
}

@Global()
@Module({
  providers: [RevalidationService],
  exports: [RevalidationService],
})
export class RevalidationModule {}
