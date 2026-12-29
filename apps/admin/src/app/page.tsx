/** AuthProvider sends everybody who opens the start address to their own home, or to the sign-in page. */
export default function StartPage() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center bg-surface text-sm text-ink-muted">
      Opening your dashboard…
    </div>
  );
}
