import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_STOCKS, SELECTION_STORAGE_KEY } from '../config';
import type { StockInfo } from '../types/market';

function isStockInfo(value: unknown): value is StockInfo {
  if (typeof value !== 'object' || value === null) return false;
  const { symbol, company } = value as Record<string, unknown>;
  return typeof symbol === 'string' && typeof company === 'string';
}

function readStoredSelection(): StockInfo[] {
  try {
    const raw = window.localStorage.getItem(SELECTION_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every(isStockInfo)) {
        return parsed.map(({ symbol, company }) => ({ symbol, company }));
      }
    }
  } catch {
    // Storage can be unavailable (private mode) or hold bad data: fall through.
  }
  return [...DEFAULT_STOCKS];
}

export interface StockSelection {
  /** Selected stocks, in the order the user picked them. */
  selected: readonly StockInfo[];
  toggle: (stock: StockInfo) => void;
  remove: (symbol: string) => void;
  /** Drops several stocks at once, e.g. ones the server does not know. */
  removeMany: (symbols: readonly string[]) => void;
  clear: () => void;
}

/**
 * The user's stock selection, remembered across page reloads.
 *
 * Each entry keeps the company name next to the symbol. The stock list is
 * loaded from the server a page at a time, so a selected stock may not be
 * on any page loaded so far; storing its name here means the table can
 * always show it without another request.
 *
 * The functions returned are wrapped in `useCallback` with an empty
 * dependency list, so they are the *same* functions on every render. That
 * matters because they are passed as props to memoised components: a new
 * function each time would make those components re-render for nothing.
 * They can stay stable because they use the "updater" form of setState
 * (`setSelected(current => ...)`) instead of reading `selected` directly.
 */
export function useSelectedStocks(): StockSelection {
  // Passing a function means it runs only on the first render.
  const [selected, setSelected] = useState<StockInfo[]>(readStoredSelection);

  useEffect(() => {
    try {
      window.localStorage.setItem(SELECTION_STORAGE_KEY, JSON.stringify(selected));
    } catch {
      // Not being able to save is not worth interrupting the user for.
    }
  }, [selected]);

  const toggle = useCallback((stock: StockInfo) => {
    setSelected((current) =>
      current.some((item) => item.symbol === stock.symbol)
        ? current.filter((item) => item.symbol !== stock.symbol)
        : [...current, { symbol: stock.symbol, company: stock.company }],
    );
  }, []);

  const remove = useCallback((symbol: string) => {
    setSelected((current) => current.filter((item) => item.symbol !== symbol));
  }, []);

  const removeMany = useCallback((symbols: readonly string[]) => {
    const unwanted = new Set(symbols);
    setSelected((current) => {
      const kept = current.filter((item) => !unwanted.has(item.symbol));
      // Returning the same array tells React nothing changed: no re-render.
      return kept.length === current.length ? current : kept;
    });
  }, []);

  const clear = useCallback(() => setSelected([]), []);

  return { selected, toggle, remove, removeMany, clear };
}
