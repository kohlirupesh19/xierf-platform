/** Remembers the result of `load` for `ttlMs`. Callers arriving together share one load; failures are not kept. */
export function timedCache<T>(load: () => Promise<T>, ttlMs: number, now: () => number = Date.now): () => Promise<T> {
  let entry: { value: Promise<T>; expiresAt: number } | null = null;
  return () => {
    if (entry && entry.expiresAt > now()) return entry.value;
    const created = { value: load(), expiresAt: now() + ttlMs };
    entry = created;
    created.value.catch(() => {
      if (entry === created) entry = null;
    });
    return created.value;
  };
}
