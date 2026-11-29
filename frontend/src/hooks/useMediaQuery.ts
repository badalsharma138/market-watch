import { useCallback, useSyncExternalStore } from 'react';

/**
 * True while the CSS media query matches, e.g. `(max-width: 640px)`.
 * The browser's `matchMedia` is another external source of truth, so this
 * uses the same hook as the quote store.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia?.(query);
      if (!list) return () => {};
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    [query],
  );
  const getSnapshot = useCallback(() => window.matchMedia?.(query).matches ?? false, [query]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
