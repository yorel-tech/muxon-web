"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface Loaded<T> {
  /** The last good answer. It stays while loading again, and when loading again fails. */
  data: T | null;
  /** Whether an answer has arrived, which can also be null. */
  loaded: boolean;
  error: unknown;
  reload: () => Promise<void>;
}

const NOTHING = { data: null, loaded: false, error: null };

/**
 * Loads something when the page opens and each time `load` changes, so wrap `load` in
 * `useCallback`. Null means that there is nothing to load yet.
 */
export function useLoaded<T>(load: (() => Promise<T>) | null): Loaded<T> {
  const [state, setState] = useState<Omit<Loaded<T>, "reload">>(NOTHING);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const current = ++latest.current;
    if (!load) return;
    try {
      const data = await load();
      // Only the latest request counts, also when an older one is answered later.
      if (current === latest.current) setState({ data, loaded: true, error: null });
    } catch (error) {
      if (current === latest.current) setState((previous) => ({ ...previous, error }));
    }
  }, [load]);

  useEffect(() => {
    setState(NOTHING);
    void reload();
    const requests = latest;
    return () => {
      requests.current++;
    };
  }, [reload]);

  return { ...state, reload };
}
