'use client';

import { useEffect, useRef } from 'react';

export const DATA_MUTATED_EVENT = 'nirvagam:data-mutated';

export function emitDataMutation(endpoint: string, method: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(DATA_MUTATED_EVENT, {
      detail: { endpoint, method, timestamp: Date.now() },
    }),
  );
}

/**
 * Seamlessly refreshes data whenever any mutating API request succeeds
 * anywhere in the app or when the browser tab regains focus/visibility.
 */
export function useAutoRefresh(
  onRefresh: () => void | Promise<void>,
  options: {
    enabled?: boolean;
    matchEndpoints?: string[];
    throttleMs?: number;
  } = {},
) {
  const { enabled = true, matchEndpoints, throttleMs = 800 } = options;
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const lastRunRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const endpointKey = matchEndpoints?.join('|') || '';

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const trigger = () => {
      const now = Date.now();
      const elapsed = now - lastRunRef.current;
      if (elapsed >= throttleMs) {
        lastRunRef.current = now;
        void refreshRef.current();
      } else {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          lastRunRef.current = Date.now();
          void refreshRef.current();
        }, throttleMs - elapsed);
      }
    };

    const handleMutated = (event: Event) => {
      const detail = (event as CustomEvent<{ endpoint?: string }>).detail;
      const endpoint = detail?.endpoint || '';
      if (
        matchEndpoints &&
        matchEndpoints.length > 0 &&
        !matchEndpoints.some((prefix) => endpoint.includes(prefix))
      ) {
        return;
      }
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        trigger();
      }, 120);
    };

    const handleFocus = () => trigger();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') trigger();
    };

    window.addEventListener(DATA_MUTATED_EVENT, handleMutated);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener(DATA_MUTATED_EVENT, handleMutated);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [enabled, throttleMs, endpointKey]);
}
