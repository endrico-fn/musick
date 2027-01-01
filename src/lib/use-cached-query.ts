import { type SetStateAction, useCallback, useEffect, useRef, useState } from "react";

import { dedupeInFlight } from "@/lib/browse-cache";
import { useDelayedFlag } from "@/lib/use-delayed-flag";

interface UseCachedQueryOptions<T> {
  cacheKey: string;
  readCache: () => T | null;
  writeCache?: (value: T) => void;
  fetcher: (options: { force: boolean }) => Promise<T>;
  dedupe?: boolean;
  skeletonDelayMs?: number;
}

export function useCachedQuery<T>({
  cacheKey,
  readCache,
  writeCache,
  fetcher,
  dedupe = true,
  skeletonDelayMs = 110,
}: UseCachedQueryOptions<T>) {
  const readRef = useRef(readCache);
  const writeRef = useRef(writeCache);
  const fetcherRef = useRef(fetcher);
  readRef.current = readCache;
  writeRef.current = writeCache;
  fetcherRef.current = fetcher;

  const [state, setState] = useState<{ key: string; value: T | null }>(() => ({
    key: cacheKey,
    value: readCache(),
  }));
  const data = state.key === cacheKey ? state.value : readCache();

  const [loadingState, setLoadingState] = useState<{ key: string; loading: boolean }>(() => ({
    key: cacheKey,
    loading: readCache() === null,
  }));
  const loading = loadingState.key === cacheKey ? loadingState.loading : data === null;
  const showSkeleton = useDelayedFlag(loading && data === null, skeletonDelayMs);

  const reqSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const setData = useCallback(
    (updater: SetStateAction<T | null>) => {
      setState((prev) => {
        const current = prev.key === cacheKey ? prev.value : readRef.current();
        const next =
          typeof updater === "function"
            ? (updater as (prevState: T | null) => T | null)(current)
            : updater;
        return { key: cacheKey, value: next };
      });
    },
    [cacheKey],
  );

  const load = useCallback(
    async (options?: { force?: boolean; silent?: boolean }) => {
      const force = options?.force ?? false;
      const silent = options?.silent ?? false;
      const seq = ++reqSeqRef.current;

      if (!force && !silent) {
        const hit = readRef.current();
        if (hit !== null) {
          setState({ key: cacheKey, value: hit });
          setLoadingState({ key: cacheKey, loading: false });
          return hit;
        }
      }

      if (!silent) {
        if (!force) setState({ key: cacheKey, value: null });
        setLoadingState({ key: cacheKey, loading: true });
      }

      try {
        const run = () => fetcherRef.current({ force });
        const result = dedupe && !force ? await dedupeInFlight(cacheKey, run) : await run();
        if (mountedRef.current && seq === reqSeqRef.current) {
          writeRef.current?.(result);
          setState({ key: cacheKey, value: result });
        }
        return result;
      } catch {
        if (mountedRef.current && seq === reqSeqRef.current && !silent && !force) {
          setState({ key: cacheKey, value: null });
        }
        return null;
      } finally {
        if (mountedRef.current && seq === reqSeqRef.current && !silent) {
          setLoadingState({ key: cacheKey, loading: false });
        }
      }
    },
    [cacheKey, dedupe],
  );

  useEffect(() => {
    void load();
    return () => {
      reqSeqRef.current += 1;
    };
  }, [load]);

  return { data, setData, loading, showSkeleton, load };
}
