import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { CACHE_TAGS } from '@/lib/api';

const MAX_PATHS = 100;
const MAX_TAGS = 50;

/** Comparing digests keeps the check constant-time without revealing the secret's length. */
function secretsMatch(provided: string, expected: string): boolean {
  const digest = (value: string): Buffer => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(provided), digest(expected));
}

function stringItems(value: unknown, limit: number): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.length > 0).slice(0, limit);
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const configuredSecret = process.env.REVALIDATE_SECRET;
  const providedSecret = req.headers.get('x-revalidate-secret');
  if (!configuredSecret || !providedSecret || !secretsMatch(providedSecret, configuredSecret)) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
  const payload = (body && typeof body === 'object' ? body : {}) as { paths?: unknown; tags?: unknown };
  const paths = stringItems(payload.paths, MAX_PATHS).filter((path) => path.startsWith('/'));
  const tags = stringItems(payload.tags, MAX_TAGS);

  // Navigation, footers and journal details appear on every page, so any change refreshes all shared data.
  new Set([...CACHE_TAGS, ...tags]).forEach((tag) => revalidateTag(tag));
  paths.forEach((path) => revalidatePath(path));
  revalidatePath('/', 'layout');

  return NextResponse.json({ revalidated: true, paths, tags });
}
