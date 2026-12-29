import { getLoginForRoles } from './role-routing';

export type SessionEndReason = 'idle' | 'expired';

const MESSAGES: Record<SessionEndReason, string> = {
  idle: 'You were signed out because there was no activity. Please sign in again.',
  expired: 'Your session has ended. Please sign in again.',
};

/** The sign-in screen for the roles that were just signed out, so Super Admins return to their passwordless form. */
export function getSessionEndPath(roles: string[], reason: SessionEndReason): string {
  return `${getLoginForRoles(roles)}?reason=${reason}`;
}

/** Only known reasons produce text, so a crafted link cannot put its own words on the sign-in screen. */
export function getSessionEndMessage(search: string): string | null {
  const reason = new URLSearchParams(search).get('reason');
  return reason === 'idle' || reason === 'expired' ? MESSAGES[reason] : null;
}
