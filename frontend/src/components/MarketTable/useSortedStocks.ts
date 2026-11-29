import { useEffect, useMemo, useState } from 'react';
import { quoteStore } from '../../lib/market';
import type { LiveQuoteField, StockInfo } from '../../types/market';
import type { ColumnDef } from './columns';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
  columnId: string;
  direction: SortDirection;
}

/** How often a sort on a live value (LTP, Change %) is re-evaluated. */
const LIVE_SORT_REFRESH_MS = 1000;
const NO_RANKING: readonly string[] = [];

/**
 * Returns the rows in display order.
 *
 * - No sort: the order the user selected the stocks in.
 * - Sort by symbol: alphabetical, worked out during render.
 * - Sort by a live value: prices move constantly, so re-sorting on every
 *   tick would make rows jump around several times a second and force the
 *   table to render on every tick. Instead the ranking is recomputed once a
 *   second, and state is only updated when the order really changed, so
 *   most seconds cause no render at all.
 */
export function useSortedStocks(
  stocks: readonly StockInfo[],
  sort: SortState | null,
  columns: readonly ColumnDef[],
): readonly StockInfo[] {
  const column = sort ? columns.find((candidate) => candidate.id === sort.columnId) : undefined;
  const liveField = column?.kind === 'live' ? column.field : undefined;
  const direction = sort?.direction ?? 'asc';

  const [ranking, setRanking] = useState<readonly string[]>(NO_RANKING);

  useEffect(() => {
    if (!liveField) return;

    const recompute = () => {
      const next = rankByField(stocks, liveField, direction);
      // Returning the previous array tells React "nothing changed": no render.
      setRanking((previous) => (sameOrder(previous, next) ? previous : next));
    };

    recompute();
    const timer = setInterval(recompute, LIVE_SORT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [stocks, liveField, direction]);

  return useMemo(() => {
    if (column?.kind === 'symbol') {
      const sign = direction === 'asc' ? 1 : -1;
      return [...stocks].sort((a, b) => sign * a.symbol.localeCompare(b.symbol));
    }
    if (liveField) {
      const position = new Map(ranking.map((symbol, index) => [symbol, index]));
      // A stock added since the last ranking goes to the end until the next one.
      const rank = (stock: StockInfo) => position.get(stock.symbol) ?? Number.MAX_SAFE_INTEGER;
      return [...stocks].sort((a, b) => rank(a) - rank(b));
    }
    return stocks;
  }, [stocks, column, liveField, direction, ranking]);
}

function rankByField(
  stocks: readonly StockInfo[],
  field: LiveQuoteField,
  direction: SortDirection,
): string[] {
  const sign = direction === 'asc' ? 1 : -1;
  return stocks
    .map((stock) => ({ symbol: stock.symbol, value: quoteStore.getField(stock.symbol, field) }))
    .sort((a, b) => {
      // Stocks whose data has not arrived yet always sink to the bottom.
      if (a.value === undefined) return b.value === undefined ? 0 : 1;
      if (b.value === undefined) return -1;
      return sign * (a.value - b.value);
    })
    .map((entry) => entry.symbol);
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((symbol, index) => symbol === b[index]);
}
