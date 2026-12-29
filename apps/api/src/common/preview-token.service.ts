import crypto from 'node:crypto';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { derivePurposeKey, resolveMasterEncryptionKey } from './security';

export interface PreviewPayload {
  kind: 'issue' | 'article' | 'journal';
  id: string;
  exp: number;
}

@Injectable()
export class PreviewTokenService implements OnModuleInit {
  private signingKey: string | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    this.getSigningKey();
  }

  private getSigningKey(): string {
    if (this.signingKey) return this.signingKey;
    const raw =
      this.config.get<string>('PREVIEW_TOKEN_SECRET') ||
      this.config.get<string>('ENCRYPTION_KEY') ||
      this.config.get<string>('REVALIDATE_SECRET');
    const master = resolveMasterEncryptionKey(raw, this.config.get<string>('NODE_ENV'));
    this.signingKey = derivePurposeKey(master, 'preview-hmac');
    return this.signingKey;
  }

  signToken(
    kind: 'issue' | 'article' | 'journal',
    id: string,
    ttlSeconds = 900,
  ): { token: string; expiresAt: string } {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payloadB64 = Buffer.from(JSON.stringify({ kind, id, exp })).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.getSigningKey())
      .update(payloadB64)
      .digest('base64url');
    return {
      token: `${payloadB64}.${sig}`,
      expiresAt: new Date(exp * 1000).toISOString(),
    };
  }

  verifyToken(token: string): PreviewPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.getSigningKey())
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

    try {
      const parsed = JSON.parse(
        Buffer.from(payloadB64, 'base64url').toString('utf8'),
      ) as PreviewPayload;
      if (
        (parsed.kind !== 'issue' && parsed.kind !== 'article' && parsed.kind !== 'journal') ||
        typeof parsed.id !== 'string' ||
        typeof parsed.exp !== 'number'
      ) {
        return null;
      }
      if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
      return parsed;
    } catch {
      return null;
    }
  }
}
