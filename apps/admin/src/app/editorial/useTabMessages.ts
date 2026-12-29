import { useCallback, useMemo, useState } from 'react';
import { ApiError } from '@/lib/api';

export interface TabMessages {
  error: string | null;
  notice: string | null;
  clear: () => void;
  /** Runs a change, shows what it returns as the notice, and reports whether it worked. */
  run: (action: () => Promise<string>, failure: string) => Promise<boolean>;
}

/** The one error and one notice shown above the open tab. */
export function useTabMessages(): TabMessages {
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const clear = useCallback(() => {
    setError(null);
    setNotice(null);
  }, []);
  const run = useCallback(
    async (action: () => Promise<string>, failure: string) => {
      clear();
      try {
        setNotice(await action());
        return true;
      } catch (err) {
        setError(err instanceof ApiError ? err.message : failure);
        return false;
      }
    },
    [clear],
  );
  return useMemo(() => ({ error, notice, clear, run }), [error, notice, clear, run]);
}
