import { useCallback, useState } from 'react';

export function usePref<T extends string | number | boolean>(key: string, fallback: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(`nf:${key}`);
      if (stored === null) return fallback;
      return (typeof fallback === 'number' ? Number(stored) : typeof fallback === 'boolean' ? stored === 'true' : stored) as T;
    } catch { return fallback; }
  });
  const update = useCallback((next: T) => {
    setValue(next);
    try { localStorage.setItem(`nf:${key}`, String(next)); } catch { /* storage unavailable */ }
  }, [key]);
  return [value, update];
}
