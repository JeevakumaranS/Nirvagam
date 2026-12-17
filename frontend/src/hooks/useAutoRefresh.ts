'use client';

import { useEffect, useRef } from 'react';

export const DATA_MUTATED_EVENT = 'nirvagam:data-mutated';
export const BRANCH_CHANGED_EVENT = 'nirvagam:branch-changed';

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
 * anywhere in the app or when the browser tab regains focus/visibility
 * after a cooldown window (preventing burst 429s).
 */
export function useAutoRefresh(
  onRefresh: () => void | Promise<void>,
  options: {
    enabled?: boolean;
    matchEndpoints?: string[];
    throttleMs?: number;
    focusCooldownMs?: number;
    refreshOnFocus?: boolean;
  } = {},
) {
  const {
    enabled = true,
    matchEndpoints,
    throttleMs = 1500,
    focusCooldownMs = 15000,
    refreshOnFocus = true,
  } = options;
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;
  const lastRunRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const endpointKey = matchEndpoints?.join('|') || '';

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    const trigger = (isFocusEvent = false) => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      const elapsed = now - lastRunRef.current;
      const minGap = isFocusEvent ? Math.max(throttleMs, focusCooldownMs) : throttleMs;

      if (elapsed >= minGap) {
        lastRunRef.current = now;
        void refreshRef.current();
      } else if (!isFocusEvent) {
        if (timerRef.current) window.clearTimeout(timerRef.current);
        timerRef.current = window.setTimeout(() => {
          lastRunRef.current = Date.now();
          void refreshRef.current();
        }, minGap - elapsed);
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
        trigger(false);
      }, 150);
    };

    const handleFocus = () => trigger(true);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') trigger(true);
    };

    const handleBranchChanged = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      lastRunRef.current = Date.now();
      void refreshRef.current();
    };

    window.addEventListener(DATA_MUTATED_EVENT, handleMutated);
    window.addEventListener(BRANCH_CHANGED_EVENT, handleBranchChanged);
    if (refreshOnFocus) {
      window.addEventListener('focus', handleFocus);
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      window.removeEventListener(DATA_MUTATED_EVENT, handleMutated);
      window.removeEventListener(BRANCH_CHANGED_EVENT, handleBranchChanged);
      if (refreshOnFocus) {
        window.removeEventListener('focus', handleFocus);
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [enabled, throttleMs, focusCooldownMs, refreshOnFocus, endpointKey]);
}
