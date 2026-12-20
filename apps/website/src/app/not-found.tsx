import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6 lg:px-8">
      <p className="font-sans text-[11px] font-semibold uppercase tracking-[0.06em] text-gold-600">
        404 &middot; Resource Not Found
      </p>
      <h1 className="mt-3 font-serif text-3xl font-semibold text-navy-950 sm:text-4xl">
        Page Not Found
      </h1>
      <p className="mt-4 font-body text-base text-ink-muted">
        The requested article, issue, or policy page could not be found or is no longer publicly available.
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3 font-sans text-xs font-medium">
        <Link
          href="/"
          className="rounded bg-navy-900 px-5 py-2.5 text-white hover:bg-navy-800"
        >
          Return Home
        </Link>
        <Link
          href="/archives"
          className="rounded border border-border-hairline bg-white px-5 py-2.5 text-navy-900 hover:bg-surface"
        >
          Browse Archives
        </Link>
        <Link
          href="/search"
          className="rounded border border-border-hairline bg-white px-5 py-2.5 text-navy-900 hover:bg-surface"
        >
          Search Articles
        </Link>
      </div>
    </div>
  );
}
