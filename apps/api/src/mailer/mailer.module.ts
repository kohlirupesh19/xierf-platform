import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import {
  escapeHtml,
  renderAccountRecoveryEmail,
  renderEditorialDecisionEmail,
  renderEditorialInvitationEmail,
  renderEmailVerificationEmail,
  renderLoginOtpEmail,
  renderManuscriptSubmittedEmail,
  renderMfaConfiguredEmail,
  renderNewDeviceLoginEmail,
  renderPasswordChangedEmail,
  renderPasswordResetOtpEmail,
  renderReviewerInvitationEmail,
  renderReviewerReminderEmail,
  renderReviewSubmittedEmail,
  renderSecurityNotificationEmail,
  renderSuperAdminLoginOtpEmail,
  renderSupervisoryUpdateEmail,
  renderSuspiciousLoginEmail,
  renderUsernameRecoveryEmail,
  type EmailBrandingConfig,
  type RenderedEmail,
} from './email-templates';
import { PrismaService } from '../prisma/prisma.module';

export interface MailSendResult {
  sent: boolean;
  reason?: 'smtp_not_configured' | 'delivery_failed';
  error?: string;
}

const MAX_SUBJECT_LENGTH = 250;

/** Journal names and titles reach the subject line, so control characters could inject mail headers. */
export function sanitizeSubject(subject: string): string {
  return subject
    .replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, ' ')
    .trim()
    .slice(0, MAX_SUBJECT_LENGTH);
}

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transporter: Transporter | null = null;
  private readonly fromHeader: string;
  private readonly replyTo?: string;
  private readonly maxRetries: number;
  private readonly branding: EmailBrandingConfig;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const port = Number(this.config.get<string>('SMTP_PORT') || 587);
    const user = this.config.get<string>('SMTP_USER')?.trim();
    const pass = this.config.get<string>('SMTP_PASS');
    const secureEnv = this.config.get<string>('SMTP_SECURE');
    const secure = secureEnv === 'true' || port === 465;

    const appName = this.config.get<string>('APP_NAME')?.trim() || 'XIERF Management Dashboard';
    const fromName = this.config.get<string>('SMTP_FROM_NAME')?.trim() || appName;
    const fromEmail =
      this.config.get<string>('SMTP_FROM_EMAIL')?.trim() ||
      this.extractEmail(this.config.get<string>('SMTP_FROM')) ||
      user ||
      'no-reply@xierf.org';

    this.fromHeader =
      this.config.get<string>('SMTP_FROM')?.trim() || `"${fromName.replace(/"/g, '')}" <${fromEmail}>`;
    this.replyTo = this.config.get<string>('SMTP_REPLY_TO')?.trim() || undefined;
    this.maxRetries = Math.max(0, Math.min(3, Number(this.config.get<string>('SMTP_MAX_RETRIES') ?? 2)));

    this.branding = {
      applicationName: appName,
      primaryColor: this.config.get<string>('BRAND_PRIMARY_COLOR')?.trim() || '#0F223D',
      accentColor: this.config.get<string>('BRAND_ACCENT_COLOR')?.trim() || '#C9A227',
      supportEmail: this.config.get<string>('SUPPORT_EMAIL')?.trim() || fromEmail,
      dashboardUrl: (this.config.get<string>('ADMIN_APP_URL') || 'http://localhost:3001').replace(/\/$/, ''),
    };

    if (host) {
      const connTimeout = Math.max(2000, Number(this.config.get<string>('SMTP_CONNECTION_TIMEOUT_MS') || 8000));
      const socketTimeout = Math.max(3000, Number(this.config.get<string>('SMTP_SOCKET_TIMEOUT_MS') || 15000));
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        requireTLS: !secure && port === 587,
        auth: user && pass ? { user, pass } : undefined,
        connectionTimeout: connTimeout,
        greetingTimeout: connTimeout,
        socketTimeout,
      });
    }
  }

  private extractEmail(raw: string | undefined): string | null {
    if (!raw) return null;
    const m = raw.match(/<([^>]+)>/);
    return m ? m[1].trim() : raw.includes('@') ? raw.trim() : null;
  }

  isConfigured(): boolean {
    return this.transporter !== null;
  }

  getBranding(): EmailBrandingConfig {
    return { ...this.branding };
  }

  async verifyConnection(): Promise<{ ok: boolean; error?: string }> {
    if (!this.transporter) {
      return { ok: false, error: 'SMTP_HOST is not configured' };
    }
    try {
      await this.transporter.verify();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    }
  }

  private async dispatch(
    to: string,
    rendered: RenderedEmail,
    purposeLabel: string,
    journalId?: string | null,
  ): Promise<MailSendResult> {
    const subject = sanitizeSubject(rendered.subject);
    if (!this.transporter) {
      this.logger.warn(`SMTP not configured; unable to deliver ${purposeLabel} email.`);
      await this.prisma.emailDeliveryLog
        .create({
          data: {
            toEmail: to,
            templateKey: purposeLabel,
            subject,
            journalId: journalId ?? null,
            status: 'FAILED',
            error: 'smtp_not_configured',
          },
        })
        .catch(() => undefined);
      return { sent: false, reason: 'smtp_not_configured', error: 'SMTP is not configured on this server.' };
    }

    let lastErr: Error | null = null;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        const info = await this.transporter.sendMail({
          from: this.fromHeader,
          replyTo: this.replyTo,
          to,
          subject,
          text: rendered.text,
          html: rendered.html,
        });
        if (!info.accepted || info.accepted.length === 0) {
          throw new Error('SMTP server did not accept any recipient');
        }
        await this.prisma.emailDeliveryLog
          .create({
            data: {
              toEmail: to,
              templateKey: purposeLabel,
              subject,
              journalId: journalId ?? null,
              status: 'SENT',
            },
          })
          .catch(() => undefined);
        return { sent: true };
      } catch (err) {
        lastErr = err as Error;
        this.logger.error(
          `SMTP delivery failed for ${purposeLabel} (attempt ${attempt + 1}/${this.maxRetries + 1}): ${lastErr.message}`,
        );
        if (attempt < this.maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }

    await this.prisma.emailDeliveryLog
      .create({
        data: {
          toEmail: to,
          templateKey: purposeLabel,
          subject,
          journalId: journalId ?? null,
          status: 'FAILED',
          error: lastErr?.message?.slice(0, 300) || 'delivery_failed',
        },
      })
      .catch(() => undefined);

    return {
      sent: false,
      reason: 'delivery_failed',
      error: lastErr?.message || 'SMTP delivery failed',
    };
  }

  sendLoginOtp(
    to: string,
    params: { userName: string; otpCode: string; expiryMinutes: number; ipAddress?: string | null; deviceLabel?: string | null },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderLoginOtpEmail(this.branding, params), 'login_otp');
  }

  sendEmailVerification(
    to: string,
    params: { userName: string; otpCode: string; expiryMinutes: number; verifyUrl?: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderEmailVerificationEmail(this.branding, params), 'email_verification');
  }

  sendPasswordResetOtp(
    to: string,
    params: { userName: string; otpCode: string; expiryMinutes: number; resetUrl?: string; ipAddress?: string | null },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderPasswordResetOtpEmail(this.branding, params), 'password_reset_otp');
  }

  async sendPasswordReset(to: string, resetUrl: string): Promise<boolean> {
    const safeUrl = escapeHtml(resetUrl);
    const res = await this.dispatch(
      to,
      {
        subject: `${this.branding.applicationName} — Password Reset Request`,
        text: `Reset link (valid 30 min): ${resetUrl}`,
        html: `<p>Use this link (valid for 30 minutes) to reset your password:</p><p><a href="${safeUrl}">${safeUrl}</a></p>`,
      },
      'password_reset_link',
    );
    return res.sent;
  }

  sendMfaConfigured(
    to: string,
    params: { userName: string; methodLabel: string; action: 'enabled' | 'disabled' | 'reset'; ipAddress?: string | null },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderMfaConfiguredEmail(this.branding, params), 'mfa_configured');
  }

  sendNewDeviceLogin(
    to: string,
    params: { userName: string; deviceLabel: string; ipAddress?: string | null; authMethod: string; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderNewDeviceLoginEmail(this.branding, params), 'new_device_login');
  }

  sendPasswordChanged(
    to: string,
    params: { userName: string; ipAddress?: string | null; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderPasswordChangedEmail(this.branding, params), 'password_changed');
  }

  sendAccountRecovery(
    to: string,
    params: { userName: string; detail: string; ipAddress?: string | null; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderAccountRecoveryEmail(this.branding, params), 'account_recovery');
  }

  sendSuspiciousLogin(
    to: string,
    params: { userName: string; reason: string; ipAddress?: string | null; deviceLabel?: string | null; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderSuspiciousLoginEmail(this.branding, params), 'suspicious_login');
  }

  sendSecurityNotification(
    to: string,
    params: { userName: string; title: string; message: string; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderSecurityNotificationEmail(this.branding, params), 'security_notification');
  }

  sendEditorialInvitation(
    to: string,
    params: {
      userName: string;
      roleLabel: string;
      journalName?: string | null;
      acceptUrl: string;
      expiryDays: number;
      message?: string | null;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderEditorialInvitationEmail(this.branding, params),
      'editorial_invitation',
      params.journalId,
    );
  }

  sendReviewerInvitation(
    to: string,
    params: {
      reviewerName: string;
      journalName: string;
      manuscriptNumber: string;
      deadlineDate: string;
      portalUrl: string;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderReviewerInvitationEmail(this.branding, params),
      'reviewer_invitation',
      params.journalId,
    );
  }

  sendReviewerReminder(
    to: string,
    params: {
      reviewerName: string;
      journalName: string;
      manuscriptNumber: string;
      deadlineDate: string;
      portalUrl: string;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderReviewerReminderEmail(this.branding, params),
      'reviewer_reminder',
      params.journalId,
    );
  }

  sendReviewSubmitted(
    to: string,
    params: { reviewerName: string; journalName: string; manuscriptNumber: string; journalId?: string | null },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderReviewSubmittedEmail(this.branding, params),
      'review_submitted',
      params.journalId,
    );
  }

  sendManuscriptSubmitted(
    to: string,
    params: {
      authorName: string;
      journalName: string;
      manuscriptNumber: string;
      title: string;
      portalUrl: string;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderManuscriptSubmittedEmail(this.branding, params),
      'manuscript_submitted',
      params.journalId,
    );
  }

  sendEditorialDecision(
    to: string,
    params: {
      authorName: string;
      journalName: string;
      manuscriptNumber: string;
      decision: string;
      portalUrl: string;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderEditorialDecisionEmail(this.branding, params),
      'editorial_decision',
      params.journalId,
    );
  }

  sendSuperAdminLoginOtp(
    to: string,
    params: { userName: string; otpCode: string; expiryMinutes: number; ipAddress?: string | null; deviceLabel?: string | null; timeIso: string },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderSuperAdminLoginOtpEmail(this.branding, params), 'super_admin_login_otp');
  }

  sendUsernameRecovery(
    to: string,
    params: { userName: string; otpCode?: string; username?: string; expiryMinutes?: number },
  ): Promise<MailSendResult> {
    return this.dispatch(to, renderUsernameRecoveryEmail(this.branding, params), 'username_recovery');
  }

  sendSupervisoryUpdate(
    to: string,
    params: {
      recipientName: string;
      journalName: string;
      resourceTitle: string;
      referenceCode: string;
      actionLabel: string;
      summary?: string | null;
      deadlineDate?: string | null;
      portalUrl: string;
      journalId?: string | null;
    },
  ): Promise<MailSendResult> {
    return this.dispatch(
      to,
      renderSupervisoryUpdateEmail(this.branding, params),
      'supervisory_update',
      params.journalId,
    );
  }
}

@Global()
@Module({
  providers: [MailerService],
  exports: [MailerService],
})
export class MailerModule {}
