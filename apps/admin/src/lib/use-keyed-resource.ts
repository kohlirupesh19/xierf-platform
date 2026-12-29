import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

interface ResourceState<T> {
  key: string | null;
  data: T | null;
  error: string | null;
}

export interface KeyedResource<T> {
  data: T | null;
  error: string | null;
  /** Fetches again. Does nothing if the screen has moved to another key since. */
  reload: () => Promise<void>;
  /** Replaces the loaded value, for example with unsaved form edits. */
  setData: (data: T) => void;
}

/**
 * Loads data that belongs to one record, such as the selected journal. Data is only ever returned for the
 * current `key`, so a slow answer for the previous journal can never be shown, or saved, under the next one.
 * A change of `revision` (for example a search text) fetches again while the old data stays visible.
 */
export function useKeyedResource<T>(
  key: string | null,
  fetcher: (key: string, signal: AbortSignal) => Promise<T>,
  revision = '',
): KeyedResource<T> {
  const [state, setState] = useState<ResourceState<T>>({ key: null, data: null, error: null });
  const controllerRef = useRef<AbortController | null>(null);
  const latestRef = useRef({ key, fetcher });
  latestRef.current = { key, fetcher };

  const reload = useCallback(async () => {
    if (!key || latestRef.current.key !== key) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const data = await latestRef.current.fetcher(key, controller.signal);
      if (!controller.signal.aborted) setState({ key, data, error: null });
    } catch (err) {
      if (controller.signal.aborted) return;
      const error = err instanceof ApiError ? err.message : 'Unable to load this data. Please try again.';
      setState((prev) => ({ key, data: prev.key === key ? prev.data : null, error }));
    }
  }, [key]);

  useEffect(() => {
    void reload();
    return () => controllerRef.current?.abort();
  }, [reload, revision]);

  const setData = useCallback((data: T) => setState({ key, data, error: null }), [key]);

  const isCurrent = state.key === key;
  return { data: isCurrent ? state.data : null, error: isCurrent ? state.error : null, reload, setData };
}
