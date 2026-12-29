import { NEXT_PARAM } from './role-routing';

export const ACCOUNT_NOT_LOADED_MESSAGE =
  'You are signed in, but your account could not be loaded. Check your connection and reload this page.';

/** Survives the step from the sign-in form to the verification code screen. */
const STORAGE_KEY = 'xierf_post_login_redirect';

/**
 * The page a user asked for before signing in, as written in the address or stored by the sign-in form.
 * Anyone can write that address, so pass it through `resolveAuthorizedRedirect` before following it.
 */
export function readRequestedPath(pathname: string): string | null {
  if (pathname === '/login') return new URLSearchParams(window.location.search).get(NEXT_PARAM);
  return pathname === '/verify-otp' ? sessionStorage.getItem(STORAGE_KEY) : null;
}

export function rememberRequestedPath(path: string | null): void {
  if (path) sessionStorage.setItem(STORAGE_KEY, path);
  else sessionStorage.removeItem(STORAGE_KEY);
}
