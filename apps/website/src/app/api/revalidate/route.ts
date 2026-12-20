import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'node:crypto';

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

export async function POST(req: NextRequest) {
  const configuredSecret = process.env.REVALIDATE_SECRET;
  const providedSecret = req.headers.get('x-revalidate-secret') || '';

  if (!configuredSecret || !providedSecret || !safeEqual(configuredSecret, providedSecret)) {
    return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as { paths?: string[]; tags?: string[] };
    const paths = Array.isArray(body.paths) ? body.paths.slice(0, 100) : [];
    const tags = Array.isArray(body.tags) ? body.tags.slice(0, 50) : [];

    for (const p of paths) {
      if (typeof p === 'string' && p.startsWith('/')) {
        revalidatePath(p);
      }
    }
    for (const t of tags) {
      if (typeof t === 'string' && t.length > 0) {
        revalidateTag(t);
      }
    }

    // Refresh RootLayout (dynamic navigation, settings, header, footer) + all shared tags
    revalidatePath('/', 'layout');
    revalidatePath('/news');
    revalidatePath('/blogs');
    revalidatePath('/journals');
    revalidatePath('/journals/compare');
    revalidatePath('/calls-for-papers');
    revalidatePath('/special-issues');
    revalidatePath('/articles');
    revalidatePath('/current-issue');
    revalidatePath('/archives');
    revalidatePath('/editorial-team');
    revalidatePath('/about');
    revalidatePath('/aim-and-scope');
    revalidatePath('/submission');
    revalidatePath('/contact');
    revalidateTag('publisher');
    revalidateTag('journals');
    revalidateTag('calls');
    revalidateTag('special-issues');
    revalidateTag('issues');
    revalidateTag('articles');
    revalidateTag('journal-settings');
    revalidateTag('pages');
    revalidateTag('editorial');
    revalidateTag('announcements');
    revalidateTag('blogs');

    return NextResponse.json({ revalidated: true, paths, tags });
  } catch {
    return NextResponse.json({ message: 'Invalid request body' }, { status: 400 });
  }
}
