'use client';

import { useEffect, useState } from 'react';

/**
 * Debounces rapidly changing values (such as search input text)
 * so API requests fire only after the user stops typing.
 */
export function useDebouncedValue<T>(value: T, delayMs = 500): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
