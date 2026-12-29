export interface EmailBrandingConfig {
  applicationName: string;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  dashboardUrl: string;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(
  branding: EmailBrandingConfig,
  heading: string,
  bodyHtml: string,
  footerNote?: string,
): string {
  const app = escapeHtml(branding.applicationName);
  const primary = escapeHtml(branding.primaryColor);
  const accent = escapeHtml(branding.accentColor);
  const support = escapeHtml(branding.supportEmail);
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f6f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:${primary};padding:24px 32px;border-bottom:3px solid ${accent};">
              <div style="font-size:15px;font-weight:700;letter-spacing:0.12em;color:#ffffff;text-transform:uppercase;">${app}</div>
              <div style="font-size:12px;color:#cbd5e1;margin-top:4px;">Security &amp; Account Notification</div>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px 0;font-size:20px;line-height:1.3;color:${primary};">${escapeHtml(heading)}</h1>
              ${bodyHtml}
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:28px 0 20px 0;" />
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
                ${footerNote ? escapeHtml(footerNote) : 'Security notice: Never share verification codes, recovery codes, or passwords with anyone. Staff will never ask for them.'}
              </p>
              <p style="margin:10px 0 0 0;font-size:12px;color:#64748b;">
                Regards,<br /><strong style="color:${primary};">${app} Security Team</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              Need help? Contact <a href="mailto:${support}" style="color:${primary};">${support}</a>.<br />
              &copy; ${year} ${app}. Automated security message — please do not reply with sensitive credentials.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function otpBlock(code: string, branding: EmailBrandingConfig): string {
  return `<div style="margin:24px 0;padding:18px 24px;background-color:#f8fafc;border:1px dashed ${escapeHtml(branding.primaryColor)};border-radius:6px;text-align:center;">
  <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#64748b;margin-bottom:6px;">One-Time Verification Code</div>
  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.32em;color:${escapeHtml(branding.primaryColor)};">${escapeHtml(code)}</div>
</div>`;
}

function metaTable(rows: Array<[string, string]>): string {
  const trs = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 12px 6px 0;font-size:12px;color:#64748b;white-space:nowrap;">${escapeHtml(k)}</td><td style="padding:6px 0;font-size:12px;font-weight:600;color:#0f172a;">${escapeHtml(v)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:16px 0;padding:12px 16px;background-color:#f8fafc;border-radius:6px;width:100%;">${trs}</table>`;
}

// 1. Login verification OTP
export function renderLoginOtpEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; otpCode: string; expiryMinutes: number; ipAddress?: string | null; deviceLabel?: string | null },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">A sign-in attempt was initiated for your ${escapeHtml(branding.applicationName)} account. Enter the verification code below inside the dashboard to complete sign-in:</p>
    ${otpBlock(params.otpCode, branding)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#475569;">This code expires in <strong>${params.expiryMinutes} minutes</strong> and can only be used once.</p>
    ${metaTable([
      ['Device', params.deviceLabel || 'Unidentified browser'],
      ['IP Address', params.ipAddress || 'Unavailable'],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;line-height:1.6;color:#475569;">If you did not initiate this login, do not share this code and contact your administrator to review your account security.</p>
  `;
  return {
    subject: `Your ${branding.applicationName} Login Verification Code`,
    text: [
      `Hello ${params.userName},`,
      '',
      `A login attempt was initiated for your ${branding.applicationName} account.`,
      `Your verification code is: ${params.otpCode}`,
      '',
      `This code expires in ${params.expiryMinutes} minutes and can only be used once.`,
      `Device: ${params.deviceLabel || 'Unidentified browser'}`,
      `IP Address: ${params.ipAddress || 'Unavailable'}`,
      '',
      'If you did not initiate this login, ignore this message and contact your administrator.',
      '',
      `Regards, ${branding.applicationName} Security Team`,
    ].join('\n'),
    html: wrapLayout(branding, 'Dashboard Login Verification', body),
  };
}

// 2. New account email verification
export function renderEmailVerificationEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; otpCode: string; expiryMinutes: number; verifyUrl?: string },
): RenderedEmail {
  const linkBtn = params.verifyUrl
    ? `<p style="margin:20px 0;"><a href="${escapeHtml(params.verifyUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 20px;border-radius:6px;">Open Email Verification Page</a></p>`
    : '';
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Please verify ownership of your email address to activate access to ${escapeHtml(branding.applicationName)}:</p>
    ${otpBlock(params.otpCode, branding)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#475569;">This verification code expires in <strong>${params.expiryMinutes} minutes</strong> and is single-use.</p>
    ${linkBtn}
  `;
  return {
    subject: `Verify Your Email Address — ${branding.applicationName}`,
    text: [
      `Hello ${params.userName},`,
      '',
      `Please verify your email address for ${branding.applicationName}.`,
      `Your email verification code is: ${params.otpCode}`,
      `Expires in ${params.expiryMinutes} minutes.`,
      params.verifyUrl ? `Verification page: ${params.verifyUrl}` : '',
      '',
      `Regards, ${branding.applicationName} Security Team`,
    ]
      .filter(Boolean)
      .join('\n'),
    html: wrapLayout(branding, 'Verify Your Email Address', body),
  };
}

// 3. Password reset OTP
export function renderPasswordResetOtpEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; otpCode: string; expiryMinutes: number; resetUrl?: string; ipAddress?: string | null },
): RenderedEmail {
  const linkBtn = params.resetUrl
    ? `<p style="margin:20px 0;"><a href="${escapeHtml(params.resetUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:10px 20px;border-radius:6px;">Continue Password Reset</a></p>`
    : '';
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">We received a request to reset the password for your ${escapeHtml(branding.applicationName)} account. Use the one-time code below on the password reset page:</p>
    ${otpBlock(params.otpCode, branding)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#475569;">This code expires in <strong>${params.expiryMinutes} minutes</strong> and can only be used once. All existing sessions will be signed out after your password is changed.</p>
    ${metaTable([['Requested from IP', params.ipAddress || 'Unavailable']])}
    ${linkBtn}
    <p style="margin:12px 0 0 0;font-size:13px;color:#475569;">If you did not request a password reset, you can safely ignore this message — your current password has not changed.</p>
  `;
  return {
    subject: `${branding.applicationName} — Password Reset Code`,
    text: [
      `Hello ${params.userName},`,
      '',
      `A password reset was requested for your ${branding.applicationName} account.`,
      `Your reset verification code is: ${params.otpCode}`,
      `Expires in ${params.expiryMinutes} minutes.`,
      params.resetUrl ? `Reset page: ${params.resetUrl}` : '',
      '',
      'If you did not request this reset, ignore this email.',
      `Regards, ${branding.applicationName} Security Team`,
    ]
      .filter(Boolean)
      .join('\n'),
    html: wrapLayout(branding, 'Password Reset Verification', body),
  };
}

// 4. MFA configuration confirmation
export function renderMfaConfiguredEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; methodLabel: string; action: 'enabled' | 'disabled' | 'reset'; ipAddress?: string | null },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Two-factor authentication (<strong>${escapeHtml(params.methodLabel)}</strong>) was <strong>${escapeHtml(params.action)}</strong> on your ${escapeHtml(branding.applicationName)} account.</p>
    ${metaTable([
      ['Method', params.methodLabel],
      ['Action', params.action.toUpperCase()],
      ['IP Address', params.ipAddress || 'Unavailable'],
      ['Timestamp', new Date().toISOString()],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#991b1b;">If you did not make this change, contact your administrator immediately to suspend your account and revoke sessions.</p>
  `;
  return {
    subject: `${branding.applicationName} — Two-Factor Authentication ${params.action}`,
    text: `Hello ${params.userName},\n\nTwo-factor authentication (${params.methodLabel}) was ${params.action} on your account from IP ${params.ipAddress || 'Unavailable'}.\n\nIf you did not make this change, contact your administrator immediately.`,
    html: wrapLayout(branding, 'MFA Configuration Updated', body),
  };
}

// 5. New device login notification
export function renderNewDeviceLoginEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; deviceLabel: string; ipAddress?: string | null; authMethod: string; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Your ${escapeHtml(branding.applicationName)} account was just accessed from a new device or browser:</p>
    ${metaTable([
      ['Device', params.deviceLabel],
      ['IP Address', params.ipAddress || 'Unavailable'],
      ['Verification Method', params.authMethod],
      ['Time (UTC)', params.timeIso],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#475569;">If this was you, no action is needed. Otherwise, visit <a href="${escapeHtml(branding.dashboardUrl)}/account" style="color:${escapeHtml(branding.primaryColor)};">Account &amp; Security</a> immediately to revoke all sessions and change your password.</p>
  `;
  return {
    subject: `${branding.applicationName} — New Device Sign-In`,
    text: `Hello ${params.userName},\n\nNew sign-in detected.\nDevice: ${params.deviceLabel}\nIP: ${params.ipAddress || 'Unavailable'}\nMethod: ${params.authMethod}\nTime: ${params.timeIso}\n\nIf this wasn't you, change your password and revoke sessions immediately.`,
    html: wrapLayout(branding, 'New Device Sign-In Detected', body),
  };
}

// 6. Password changed notification
export function renderPasswordChangedEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; ipAddress?: string | null; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">The password for your ${escapeHtml(branding.applicationName)} account was changed successfully. All other active sessions have been revoked.</p>
    ${metaTable([
      ['IP Address', params.ipAddress || 'Unavailable'],
      ['Time (UTC)', params.timeIso],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#991b1b;">If you did not change your password, contact your administrator immediately.</p>
  `;
  return {
    subject: `${branding.applicationName} — Your Password Was Changed`,
    text: `Hello ${params.userName},\n\nYour password was changed at ${params.timeIso} from IP ${params.ipAddress || 'Unavailable'}. Other sessions have been revoked.`,
    html: wrapLayout(branding, 'Password Changed', body),
  };
}

// 7. Account recovery notification
export function renderAccountRecoveryEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; detail: string; ipAddress?: string | null; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">${escapeHtml(params.detail)}</p>
    ${metaTable([
      ['IP Address', params.ipAddress || 'Unavailable'],
      ['Time (UTC)', params.timeIso],
    ])}
  `;
  return {
    subject: `${branding.applicationName} — Account Recovery Notice`,
    text: `Hello ${params.userName},\n\n${params.detail}\nIP: ${params.ipAddress || 'Unavailable'}\nTime: ${params.timeIso}`,
    html: wrapLayout(branding, 'Account Recovery Notice', body),
  };
}

// 8. Suspicious login alert
export function renderSuspiciousLoginEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; reason: string; ipAddress?: string | null; deviceLabel?: string | null; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#991b1b;"><strong>We detected unusual authentication activity on your account:</strong> ${escapeHtml(params.reason)}</p>
    ${metaTable([
      ['Device', params.deviceLabel || 'Unidentified'],
      ['IP Address', params.ipAddress || 'Unavailable'],
      ['Time (UTC)', params.timeIso],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;color:#475569;">If this was not you, sign in and change your password or notify your administrator right away.</p>
  `;
  return {
    subject: `[Alert] ${branding.applicationName} — Suspicious Login Activity`,
    text: `Hello ${params.userName},\n\nSuspicious login activity detected: ${params.reason}\nDevice: ${params.deviceLabel || 'Unidentified'}\nIP: ${params.ipAddress || 'Unavailable'}\nTime: ${params.timeIso}`,
    html: wrapLayout(branding, 'Suspicious Login Alert', body),
  };
}

// 9. General account security notification
export function renderSecurityNotificationEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; title: string; message: string; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">${escapeHtml(params.message)}</p>
    ${metaTable([['Time (UTC)', params.timeIso]])}
  `;
  return {
    subject: `${branding.applicationName} — ${params.title}`,
    text: `Hello ${params.userName},\n\n${params.title}\n\n${params.message}\nTime: ${params.timeIso}`,
    html: wrapLayout(branding, params.title, body),
  };
}

// 10. Editorial / Role Invitation
export function renderEditorialInvitationEmail(
  branding: EmailBrandingConfig,
  params: {
    userName: string;
    roleLabel: string;
    journalName?: string | null;
    acceptUrl: string;
    expiryDays: number;
    message?: string | null;
  },
): RenderedEmail {
  const scopeText = params.journalName ? ` for ${params.journalName}` : ' on the platform';
  const noteHtml = params.message
    ? `<blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid ${escapeHtml(branding.accentColor)};background:#f8fafc;font-size:13px;color:#334155;">${escapeHtml(params.message)}</blockquote>`
    : '';
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">You have been invited to join ${escapeHtml(branding.applicationName)} as <strong>${escapeHtml(params.roleLabel)}</strong>${escapeHtml(scopeText)}.</p>
    ${noteHtml}
    <p style="margin:20px 0;">
      <a href="${escapeHtml(params.acceptUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">Accept Invitation &amp; Activate Account</a>
    </p>
    <p style="margin:0;font-size:12px;color:#64748b;">This invitation link expires in ${params.expiryDays} day(s) and can only be used once.</p>
  `;
  return {
    subject: `Invitation: ${params.roleLabel}${scopeText} — ${branding.applicationName}`,
    text: `Hello ${params.userName},\n\nYou have been invited as ${params.roleLabel}${scopeText}.\nAccept & activate: ${params.acceptUrl}\nExpires in ${params.expiryDays} day(s).`,
    html: wrapLayout(branding, 'Editorial Role Invitation', body),
  };
}

// 11. Reviewer Invitation (no confidential manuscript text leaked)
export function renderReviewerInvitationEmail(
  branding: EmailBrandingConfig,
  params: {
    reviewerName: string;
    journalName: string;
    manuscriptNumber: string;
    deadlineDate: string;
    portalUrl: string;
  },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Dear ${escapeHtml(params.reviewerName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">You are invited to serve as a peer reviewer for <strong>${escapeHtml(params.journalName)}</strong>.</p>
    ${metaTable([
      ['Manuscript ID', params.manuscriptNumber],
      ['Requested Deadline', params.deadlineDate],
    ])}
    <p style="margin:0 0 16px 0;font-size:13px;color:#475569;">Please sign in to your Reviewer Workspace to review the assignment details, declare any conflict of interest, and accept or decline the invitation.</p>
    <p style="margin:20px 0;">
      <a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">Open Reviewer Workspace</a>
    </p>
  `;
  return {
    subject: `[${params.journalName}] Peer Review Invitation — ${params.manuscriptNumber}`,
    text: `Dear ${params.reviewerName},\n\nYou are invited to review manuscript ${params.manuscriptNumber} for ${params.journalName}.\nDeadline: ${params.deadlineDate}\nOpen workspace: ${params.portalUrl}`,
    html: wrapLayout(branding, 'Peer Review Invitation', body),
  };
}

// 12. Reviewer Deadline Reminder
export function renderReviewerReminderEmail(
  branding: EmailBrandingConfig,
  params: { reviewerName: string; journalName: string; manuscriptNumber: string; deadlineDate: string; portalUrl: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Dear ${escapeHtml(params.reviewerName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">This is a friendly reminder regarding your peer review for <strong>${escapeHtml(params.journalName)}</strong>.</p>
    ${metaTable([
      ['Manuscript ID', params.manuscriptNumber],
      ['Review Deadline', params.deadlineDate],
    ])}
    <p style="margin:20px 0;"><a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">Continue Review</a></p>
  `;
  return {
    subject: `Reminder: Review Due for ${params.manuscriptNumber} — ${params.journalName}`,
    text: `Dear ${params.reviewerName},\n\nReminder: Your review for ${params.manuscriptNumber} (${params.journalName}) is due on ${params.deadlineDate}.\nContinue: ${params.portalUrl}`,
    html: wrapLayout(branding, 'Peer Review Reminder', body),
  };
}

// 13. Manuscript Submission Confirmation
export function renderManuscriptSubmittedEmail(
  branding: EmailBrandingConfig,
  params: { authorName: string; journalName: string; manuscriptNumber: string; title: string; portalUrl: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Dear ${escapeHtml(params.authorName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Your manuscript has been successfully submitted to <strong>${escapeHtml(params.journalName)}</strong>.</p>
    ${metaTable([
      ['Manuscript ID', params.manuscriptNumber],
      ['Title', params.title],
    ])}
    <p style="margin:20px 0;"><a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">Track Submission</a></p>
  `;
  return {
    subject: `[${params.journalName}] Submission Received — ${params.manuscriptNumber}`,
    text: `Dear ${params.authorName},\n\nYour manuscript "${params.title}" (${params.manuscriptNumber}) was submitted to ${params.journalName}.\nTrack: ${params.portalUrl}`,
    html: wrapLayout(branding, 'Submission Confirmation', body),
  };
}

// 14. Editorial Decision Notification (author)
export function renderEditorialDecisionEmail(
  branding: EmailBrandingConfig,
  params: { authorName: string; journalName: string; manuscriptNumber: string; decision: string; portalUrl: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Dear ${escapeHtml(params.authorName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">An editorial decision has been issued for your manuscript at <strong>${escapeHtml(params.journalName)}</strong>.</p>
    ${metaTable([
      ['Manuscript ID', params.manuscriptNumber],
      ['Decision', params.decision],
    ])}
    <p style="margin:0 0 16px 0;font-size:13px;color:#475569;">Please sign in to your Author Workspace to view the full decision letter and any released reviewer feedback.</p>
    <p style="margin:20px 0;"><a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;padding:11px 22px;border-radius:6px;">View Decision Details</a></p>
  `;
  return {
    subject: `[${params.journalName}] Editorial Decision — ${params.manuscriptNumber}`,
    text: `Dear ${params.authorName},\n\nDecision issued for ${params.manuscriptNumber} (${params.journalName}): ${params.decision}.\nView in portal: ${params.portalUrl}`,
    html: wrapLayout(branding, 'Editorial Decision Issued', body),
  };
}

// 15. Username Recovery OTP & Result
export function renderUsernameRecoveryEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; otpCode?: string; username?: string; expiryMinutes?: number },
): RenderedEmail {
  const body = params.otpCode
    ? `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Use this one-time code to verify your email address and recover your account username:</p>
      ${otpBlock(params.otpCode, branding)}
      <p style="margin:0;font-size:12px;color:#64748b;">Expires in ${params.expiryMinutes ?? 10} minutes.</p>
    `
    : `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Your username recovery check succeeded. Your registered username is:</p>
      ${metaTable([['Username', params.username || 'Use your email address to sign in']])}
    `;
  return {
    subject: `${branding.applicationName} — Username Recovery`,
    text: params.otpCode
      ? `Hello ${params.userName},\n\nYour username recovery code is: ${params.otpCode}`
      : `Hello ${params.userName},\n\nYour registered username is: ${params.username || 'Use your email address to sign in'}`,
    html: wrapLayout(branding, 'Username Recovery', body),
  };
}

// 17. Super Admin Passwordless Login OTP
export function renderSuperAdminLoginOtpEmail(
  branding: EmailBrandingConfig,
  params: { userName: string; otpCode: string; expiryMinutes: number; ipAddress?: string | null; deviceLabel?: string | null; timeIso: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.userName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">A passwordless Super Administrator sign-in was requested for your protected ${escapeHtml(branding.applicationName)} account. Enter the code below on the Super Admin login page:</p>
    ${otpBlock(params.otpCode, branding)}
    <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#475569;">This code expires in <strong>${params.expiryMinutes} minutes</strong> and can only be used once.</p>
    ${metaTable([
      ['Request Time (UTC)', params.timeIso],
      ['Device', params.deviceLabel || 'Unidentified browser'],
      ['IP Address', params.ipAddress || 'Unavailable'],
    ])}
    <p style="margin:12px 0 0 0;font-size:13px;line-height:1.6;color:#991b1b;">If you did not request this verification code, ignore this message and review your Super Admin login history immediately. Never share this code with anyone.</p>
  `;
  return {
    subject: 'Your Super Admin Login Verification Code',
    text: [
      `Hello ${params.userName},`,
      '',
      `Your ${branding.applicationName} Super Admin login verification code is: ${params.otpCode}`,
      `Expires in ${params.expiryMinutes} minutes (single use).`,
      `Request time (UTC): ${params.timeIso}`,
      `Device: ${params.deviceLabel || 'Unidentified browser'}`,
      `IP Address: ${params.ipAddress || 'Unavailable'}`,
      '',
      'If you did not initiate this login, ignore this message and review security logs immediately.',
    ].join('\n'),
    html: wrapLayout(branding, 'Super Admin Login Verification', body),
  };
}

// 16. Review Submission Confirmation
export function renderReviewSubmittedEmail(
  branding: EmailBrandingConfig,
  params: { reviewerName: string; journalName: string; manuscriptNumber: string },
): RenderedEmail {
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Dear ${escapeHtml(params.reviewerName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Thank you for submitting your peer review for manuscript <strong>${escapeHtml(params.manuscriptNumber)}</strong> in <strong>${escapeHtml(params.journalName)}</strong>.</p>
    <p style="margin:0;font-size:13px;color:#475569;">The editorial team greatly appreciates your scholarly contribution.</p>
  `;
  return {
    subject: `[${params.journalName}] Thank You for Your Review — ${params.manuscriptNumber}`,
    text: `Dear ${params.reviewerName},\n\nThank you for submitting your review for ${params.manuscriptNumber} in ${params.journalName}.`,
    html: wrapLayout(branding, 'Review Received', body),
  };
}

// 17. Publisher Supervisory Review Notification (never includes internal notes!)
export function renderSupervisoryUpdateEmail(
  branding: EmailBrandingConfig,
  params: {
    recipientName: string;
    journalName: string;
    resourceTitle: string;
    referenceCode: string;
    actionLabel: string;
    summary?: string | null;
    deadlineDate?: string | null;
    portalUrl: string;
  },
): RenderedEmail {
  const rows: Array<[string, string]> = [
    ['Journal', params.journalName],
    ['Reference', params.referenceCode],
    ['Resource', params.resourceTitle],
    ['Status / Action', params.actionLabel],
  ];
  if (params.deadlineDate) rows.push(['Response Deadline', params.deadlineDate]);
  const body = `
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hello ${escapeHtml(params.recipientName)},</p>
    <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">There is a publisher supervisory update requiring your attention.</p>
    ${metaTable(rows)}
    ${params.summary ? `<div style="margin:16px 0;padding:12px 16px;background-color:#f8fafc;border-left:3px solid ${escapeHtml(branding.accentColor)};font-size:13px;line-height:1.5;color:#1e293b;">${escapeHtml(params.summary)}</div>` : ''}
    <p style="margin:20px 0 0 0;"><a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;padding:10px 20px;background-color:${escapeHtml(branding.primaryColor)};color:#ffffff;text-decoration:none;border-radius:6px;font-size:13px;font-weight:600;">Open in Dashboard</a></p>
  `;
  return {
    subject: `[${params.journalName}] ${params.actionLabel} — ${params.referenceCode}`,
    text: [
      `Hello ${params.recipientName},`,
      '',
      `Journal: ${params.journalName}`,
      `Reference: ${params.referenceCode}`,
      `Resource: ${params.resourceTitle}`,
      `Action: ${params.actionLabel}`,
      ...(params.summary ? ['', params.summary] : []),
      ...(params.deadlineDate ? [`Deadline: ${params.deadlineDate}`] : []),
      '',
      `Open in dashboard: ${params.portalUrl}`,
    ].join('\n'),
    html: wrapLayout(
      branding,
      params.actionLabel,
      body,
      'This notification contains no confidential manuscript files or private internal notes.',
    ),
  };
}
