import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.module';
import { AuditService } from '../audit/audit.module';
import { generateOpaqueToken, sha256Hex } from '../common/security';
import { AuthService } from './auth.service';
import {
  generatePkcePair,
  generateRandomParam,
  hasMfaAssurance,
  safeEqual,
  signOidcCookie,
  verifyJwtWithJwks,
  verifyOidcCookie,
  type JwksDocument,
} from './oidc-crypto';

interface OidcDiscovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
}

export const OIDC_TX_COOKIE_NAME = 'xierf_oidc_tx';

@Injectable()
export class OidcService {
  private readonly logger = new Logger(OidcService.name);
  private discoveryCache: { value: OidcDiscovery; expiresAt: number } | null = null;
  private jwksCache: { value: JwksDocument; expiresAt: number } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly authService: AuthService,
  ) {}

  getSettings() {
    const issuerUrl = (this.config.get<string>('AUTHENTIK_ISSUER_URL') || '').replace(/\/$/, '');
    const discoveryUrl = (
      this.config.get<string>('AUTHENTIK_DISCOVERY_URL') ||
      (issuerUrl ? `${issuerUrl}/.well-known/openid-configuration` : '')
    ).trim();
    const clientId = this.config.get<string>('AUTHENTIK_CLIENT_ID') || '';
    const clientSecret = this.config.get<string>('AUTHENTIK_CLIENT_SECRET') || '';
    const redirectUri = this.config.get<string>('AUTHENTIK_REDIRECT_URI') || '';
    const postLogoutRedirectUri =
      this.config.get<string>('AUTHENTIK_POST_LOGOUT_REDIRECT_URI') ||
      `${(this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, '')}/login`;
    const scopes = this.config.get<string>('AUTHENTIK_SCOPES') || 'openid profile email';
    const requireMfa = this.config.get<string>('AUTHENTIK_REQUIRE_MFA') !== 'false';
    const legacyLoginEnabled = this.config.get<string>('LEGACY_LOGIN_ENABLED') !== 'false';
    const configured = Boolean(discoveryUrl && clientId && redirectUri);
    const signingKey =
      this.config.get<string>('ENCRYPTION_KEY') ||
      'dev-only-insecure-oidc-tx-key-change-in-production';

    return {
      configured,
      issuerUrl,
      discoveryUrl,
      clientId,
      clientSecret,
      redirectUri,
      postLogoutRedirectUri,
      scopes,
      requireMfa,
      legacyLoginEnabled,
      signingKey,
    };
  }

  getPublicStatus() {
    const s = this.getSettings();
    return {
      oidcEnabled: s.configured,
      provider: 'authentik',
      requireMfa: s.requireMfa,
      legacyLoginEnabled: s.legacyLoginEnabled,
      loginUrl: s.configured ? '/api/auth/oidc/login' : null,
    };
  }

  private async getDiscovery(): Promise<OidcDiscovery> {
    if (this.discoveryCache && this.discoveryCache.expiresAt > Date.now()) {
      return this.discoveryCache.value;
    }
    const { discoveryUrl } = this.getSettings();
    const res = await fetch(discoveryUrl, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`OIDC discovery failed with status ${res.status}`);
    const value = (await res.json()) as OidcDiscovery;
    this.discoveryCache = { value, expiresAt: Date.now() + 5 * 60_000 };
    return value;
  }

  private async getJwks(jwksUri: string, forceRefresh = false): Promise<JwksDocument> {
    if (!forceRefresh && this.jwksCache && this.jwksCache.expiresAt > Date.now()) {
      return this.jwksCache.value;
    }
    const res = await fetch(jwksUri, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`JWKS fetch failed with status ${res.status}`);
    const value = (await res.json()) as JwksDocument;
    this.jwksCache = { value, expiresAt: Date.now() + 5 * 60_000 };
    return value;
  }

  async buildAuthorizationRedirect(): Promise<{
    redirectUrl: string;
    txCookieValue: string;
    cookieSecure: boolean;
  }> {
    const s = this.getSettings();
    if (!s.configured) {
      throw new UnauthorizedException('authentik OIDC is not configured on this server.');
    }

    const discovery = await this.getDiscovery();
    const { codeVerifier, codeChallenge, method } = generatePkcePair();
    const state = generateRandomParam(24);
    const nonce = generateRandomParam(24);
    const exp = Math.floor(Date.now() / 1000) + 600; // 10 min

    const authUrl = new URL(discovery.authorization_endpoint);
    authUrl.searchParams.set('client_id', s.clientId);
    authUrl.searchParams.set('redirect_uri', s.redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', s.scopes);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', method);

    const txCookieValue = signOidcCookie({ state, nonce, codeVerifier, exp }, s.signingKey);
    const { options } = this.authService.getCookieConfig();
    return {
      redirectUrl: authUrl.toString(),
      txCookieValue,
      cookieSecure: options.secure,
    };
  }

  async handleCallback(params: {
    code?: string;
    state?: string;
    txCookieRaw?: string;
    ipAddress: string | null;
    userAgent: string | null;
  }): Promise<{ sessionToken: string; expiresAt: string; redirectTo: string }> {
    const s = this.getSettings();
    if (!s.configured) {
      throw new UnauthorizedException('authentik OIDC is not configured.');
    }
    if (!params.code || !params.state || !params.txCookieRaw) {
      throw new UnauthorizedException('Missing OIDC callback parameters.');
    }

    const tx = verifyOidcCookie(params.txCookieRaw, s.signingKey);
    if (!tx || !safeEqual(tx.state, params.state)) {
      await this.audit.log({
        action: 'auth.oidc_login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadata: { reason: 'invalid_state_or_tx_cookie' },
      });
      throw new UnauthorizedException('Invalid or expired authentication state.');
    }

    const discovery = await this.getDiscovery();
    const tokenBody = new URLSearchParams({
      grant_type: 'authorization_code',
      code: params.code,
      redirect_uri: s.redirectUri,
      client_id: s.clientId,
      code_verifier: tx.codeVerifier,
    });
    if (s.clientSecret) {
      tokenBody.set('client_secret', s.clientSecret);
    }

    const tokenRes = await fetch(discovery.token_endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString(),
      signal: AbortSignal.timeout(8000),
    });
    if (!tokenRes.ok) {
      this.logger.warn(`OIDC token exchange failed with HTTP ${tokenRes.status}`);
      await this.audit.log({
        action: 'auth.oidc_login_failed',
        resourceType: 'session',
        outcome: 'FAILURE',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadata: { reason: 'token_exchange_failed', status: tokenRes.status },
      });
      throw new UnauthorizedException('Failed to complete identity provider token exchange.');
    }

    const tokenJson = (await tokenRes.json()) as { id_token?: string };
    if (!tokenJson.id_token) {
      throw new UnauthorizedException('Identity provider response missing id_token.');
    }

    let jwks = await this.getJwks(discovery.jwks_uri);
    let claims;
    try {
      claims = verifyJwtWithJwks(tokenJson.id_token, jwks, {
        expectedIssuer: discovery.issuer,
        expectedAudience: s.clientId,
        expectedNonce: tx.nonce,
      });
    } catch {
      // Retry once after refreshing JWKS in case of key rotation
      jwks = await this.getJwks(discovery.jwks_uri, true);
      claims = verifyJwtWithJwks(tokenJson.id_token, jwks, {
        expectedIssuer: discovery.issuer,
        expectedAudience: s.clientId,
        expectedNonce: tx.nonce,
      });
    }

    if (s.requireMfa && !hasMfaAssurance(claims)) {
      await this.audit.log({
        actorEmail: claims.email ?? null,
        action: 'auth.oidc_mfa_rejected',
        resourceType: 'session',
        outcome: 'DENIED',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadata: { issuer: claims.iss, subject: claims.sub, amr: claims.amr ?? [] },
      });
      throw new UnauthorizedException(
        'Multi-factor authentication (Email OTP) is required to access this dashboard.',
      );
    }

    // Strict immutable (issuer, subject) lookup — NEVER auto-link unverified email
    const identity = await this.prisma.externalIdentity.findUnique({
      where: { issuer_subject: { issuer: claims.iss, subject: claims.sub } },
      include: { user: true },
    });

    if (!identity || !identity.user || !identity.user.isActive || identity.identityStatus !== 'ACTIVE') {
      await this.audit.log({
        actorEmail: claims.email ?? null,
        action: 'auth.oidc_unlinked_identity',
        resourceType: 'external_identity',
        outcome: 'DENIED',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        metadata: { issuer: claims.iss, subject: claims.sub },
      });
      throw new UnauthorizedException(
        'Your authentik identity is not linked to an active administrator account. Contact a Super Administrator.',
      );
    }

    const { ttlMs } = this.authService.getCookieConfig();
    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const csrfToken = generateOpaqueToken(24);
    const expiresAt = new Date(Date.now() + ttlMs);

    await this.prisma.$transaction([
      this.prisma.externalIdentity.update({
        where: { id: identity.id },
        data: {
          emailSnapshot: claims.email ?? identity.emailSnapshot,
          emailVerifiedSnapshot: Boolean(claims.email_verified),
          lastLoginAt: new Date(),
        },
      }),
      this.prisma.adminUser.update({
        where: { id: identity.user.id },
        data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      }),
      this.prisma.session.create({
        data: {
          userId: identity.user.id,
          tokenHash,
          csrfToken,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent?.slice(0, 400) ?? null,
          expiresAt,
        },
      }),
    ]);

    await this.audit.log({
      actorId: identity.user.id,
      actorEmail: identity.user.email,
      action: 'auth.oidc_login_success',
      resourceType: 'session',
      outcome: 'SUCCESS',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      metadata: { issuer: claims.iss, subject: claims.sub, amr: claims.amr ?? [] },
    });

    const redirectTo = this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001';
    return {
      sessionToken: rawToken,
      expiresAt: expiresAt.toISOString(),
      redirectTo,
    };
  }

  async getLogoutUrl(): Promise<string> {
    const s = this.getSettings();
    if (!s.configured) return s.postLogoutRedirectUri;
    try {
      const discovery = await this.getDiscovery();
      if (!discovery.end_session_endpoint) return s.postLogoutRedirectUri;
      const url = new URL(discovery.end_session_endpoint);
      url.searchParams.set('post_logout_redirect_uri', s.postLogoutRedirectUri);
      url.searchParams.set('client_id', s.clientId);
      return url.toString();
    } catch {
      return s.postLogoutRedirectUri;
    }
  }
}
