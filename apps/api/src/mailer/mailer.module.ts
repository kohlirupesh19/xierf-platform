import { Global, Injectable, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private readonly transporter: Transporter | null = null;
  private readonly from: string;

  constructor(private readonly config: ConfigService) {
    const host = this.config.get<string>('SMTP_HOST');
    const port = Number(this.config.get<string>('SMTP_PORT') || 587);
    const user = this.config.get<string>('SMTP_USER');
    const pass = this.config.get<string>('SMTP_PASS');
    this.from = this.config.get<string>('SMTP_FROM') || 'IJFMA Editorial Office <no-reply@example.org>';

    if (host) {
      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure: this.config.get<string>('SMTP_SECURE') === 'true',
        auth: user && pass ? { user, pass } : undefined,
      });
    }
  }

  isConfigured(): boolean {
    return this.transporter !== null;
  }

  async sendPasswordReset(to: string, resetUrl: string): Promise<boolean> {
    if (!this.transporter) {
      this.logger.warn(
        `SMTP is not configured; password reset email could not be sent to ${to}. Configure SMTP_HOST to enable delivery.`,
      );
      return false;
    }

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: 'IJFMA Management Dashboard — Password Reset Request',
        text: [
          'A password reset was requested for your IJFMA Management Dashboard account.',
          '',
          `Reset link (valid for 30 minutes): ${resetUrl}`,
          '',
          'If you did not request this reset, you can safely ignore this message.',
        ].join('\n'),
      });
      return true;
    } catch (err) {
      this.logger.error(`Failed to send password reset email: ${(err as Error).message}`);
      return false;
    }
  }
}

@Global()
@Module({
  providers: [MailerService],
  exports: [MailerService],
})
export class MailerModule {}
