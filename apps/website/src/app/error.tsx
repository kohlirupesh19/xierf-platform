'use client';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-20 text-center">
      <h1 className="font-serif text-2xl font-semibold text-navy-950">This page is temporarily unavailable</h1>
      <p className="mt-2 font-body text-sm text-ink-muted">
        We could not load this content just now. Please try again in a moment.
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-6 rounded bg-navy-900 px-4 py-2 font-sans text-xs font-medium text-white hover:bg-navy-800"
      >
        Try Again
      </button>
    </div>
  );
}
