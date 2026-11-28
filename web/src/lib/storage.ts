import { useCallback, useState } from 'react';

// localStorage can be unavailable (private windows, blocked site data, sandboxed webviews),
// so every access is guarded and the app always works without it.

export function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore: preferences simply won't persist.
  }
}

/** `useState` that is persisted as JSON. `sanitize` repairs missing or invalid stored values. */
export function usePersistentState<T>(
  key: string,
  sanitize: (raw: unknown) => T,
): [T, (update: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const raw = readStorage(key);
    let parsed: unknown = undefined;
    if (raw !== null) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = undefined;
      }
    }
    return sanitize(parsed);
  });

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
        writeStorage(key, JSON.stringify(resolved));
        return resolved;
      });
    },
    [key],
  );

  return [value, update];
}
