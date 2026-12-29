import Link from 'next/link';

/** Shown when a draft preview link has no token, or one that no longer works. */
export function PreviewNotice({ kind, hasToken }: { kind: 'article' | 'issue' | 'journal'; hasToken: boolean }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="font-serif text-2xl font-semibold text-navy-950">
        {hasToken ? 'Preview Link Invalid or Expired' : 'Preview Token Required'}
      </h1>
      <p className="mt-2 font-body text-sm text-ink-muted">
        {hasToken
          ? `Draft preview links expire after 15 minutes. Open a fresh ${kind} preview from the management dashboard.`
          : `Open ${kind} previews directly from the management dashboard.`}
      </p>
      <Link
        href="/"
        className="mt-6 inline-block rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white"
      >
        Return Home
      </Link>
    </div>
  );
}
