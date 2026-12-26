'use client';

import { getActiveDevRole, isDevAuthDisabledClient } from './portal-mode';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(
  /\/$/,
  '',
);

export const WEBSITE_URL = (
  process.env.NEXT_PUBLIC_WEBSITE_URL || 'http://localhost:3000'
).replace(/\/$/, '');

let inMemoryCsrfToken: string | null = null;

export function setCsrfToken(token: string | null) {
  inMemoryCsrfToken = token;
}

export class ApiError extends Error {
  status: number;
  errors?: Array<{ path?: string; message: string }> | string[];

  constructor(
    status: number,
    message: string,
    errors?: Array<{ path?: string; message: string }> | string[],
  ) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);

  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && inMemoryCsrfToken) {
    headers.set('X-CSRF-Token', inMemoryCsrfToken);
  }
  if (isDevAuthDisabledClient() && !headers.has('X-Dev-Portal-Role')) {
    headers.set('X-Dev-Portal-Role', getActiveDevRole());
  }

  const res = await fetch(`${API_URL}/api${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (res.status === 204) return undefined as T;

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const payload = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
    const rawErrors = Array.isArray(payload.errors)
      ? (payload.errors as Array<{ path?: string; message?: string } | string>)
      : undefined;
    const errorDetails = rawErrors
      ?.map((e) => (typeof e === 'string' ? e : e.path ? `${e.path}: ${e.message}` : e.message))
      .filter(Boolean)
      .join('; ');
    const baseMsg =
      typeof payload.message === 'string'
        ? payload.message
        : res.status === 401
          ? 'Your session has expired. Please sign in again.'
          : `Request failed with status ${res.status}`;
    const msg = errorDetails ? `${baseMsg} — ${errorDetails}` : baseMsg;
    throw new ApiError(
      res.status,
      msg,
      Array.isArray(payload.errors) ? (payload.errors as Array<{ path?: string; message: string }> | string[]) : undefined,
    );
  }

  return data as T;
}

export async function uploadMediaFile(
  file: File,
  opts: { visibility?: 'PUBLIC' | 'PRIVATE'; expectedKind?: 'pdf' | 'image' } = {},
): Promise<{ id: string; originalName: string; mimeType: string; sizeBytes: number; url: string }> {
  const form = new FormData();
  form.append('file', file);
  const sp = new URLSearchParams();
  if (opts.visibility) sp.set('visibility', opts.visibility);
  if (opts.expectedKind) sp.set('expectedKind', opts.expectedKind);
  const qs = sp.toString();
  return apiRequest(`/admin/media/upload${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    body: form,
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}
