import { memo, useCallback, useState } from 'react';
import { useStockSearch } from '../../hooks/useStockSearch';
import type { StockInfo } from '../../types/market';
import { StockSelect } from './StockSelect';

export interface StockPickerProps {
  /** Symbols currently picked, in pick order. */
  selected: readonly string[];
  onToggle: (stock: StockInfo) => void;
  onRemove: (symbol: string) => void;
  onClear: () => void;
  labelledBy?: string;
}

/**
 * The stock dropdown wired to the server.
 *
 * This is the "container" half of a common split:
 *
 *   StockSelect  knows how a multi-select looks and behaves, nothing about
 *                where its options come from;
 *   StockPicker  knows the options come from `GET /api/stocks`, one page at
 *                a time, and nothing about how they are drawn.
 *
 * Keeping the fetching here also means typing in the search box re-renders
 * only this component and the dropdown, not App or the table.
 *
 * The first page is requested when the dropdown is first opened, not on
 * page load: the table does not need the stock list to show its rows.
 */
export const StockPicker = memo(function StockPicker(props: StockPickerProps) {
  const [activated, setActivated] = useState(false);
  const stocks = useStockSearch(activated);
  const activate = useCallback(() => setActivated(true), []);

  return (
    <StockSelect
      {...props}
      options={stocks.options}
      total={stocks.total}
      status={stocks.status}
      hasMore={stocks.hasMore}
      onSearch={stocks.search}
      onLoadMore={stocks.loadMore}
      onRetry={stocks.retry}
      onOpen={activate}
    />
  );
});
