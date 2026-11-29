import { useCallback, useSyncExternalStore } from 'react';
import { quoteStore } from '../lib/market';
import type { LiveQuoteField } from '../types/market';

/**
 * Subscribes a component to ONE value of ONE stock and returns it as the
 * text to display.
 *
 * `useSyncExternalStore` is React's hook for reading data that lives
 * outside React. It needs two functions:
 *
 *   subscribe(onChange)  how to listen for changes; returns "stop listening"
 *   getSnapshot()        how to read the current value
 *
 * After every change React calls `getSnapshot()` again and re-renders the
 * component only if the result differs from last time. Because the snapshot
 * here is the *formatted text*, a cell re-renders only when what it shows
 * would actually change: a volume going from 12,519,255 to 12,519,810 is
 * still "12.5M", so that cell is left alone.
 *
 * `format` must be a stable function (defined once at module level), or
 * the subscription would be recreated on every render.
 */
export function useQuoteText(
  symbol: string,
  field: LiveQuoteField,
  format: (value: number | undefined) => string,
): string {
  const subscribe = useCallback(
    (onChange: () => void) => quoteStore.subscribeCell(symbol, field, onChange),
    [symbol, field],
  );
  const getSnapshot = useCallback(
    () => format(quoteStore.getField(symbol, field)),
    [symbol, field, format],
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}
