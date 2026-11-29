import { useEffect, useId, useMemo } from 'react';
import { ConnectionNotice } from './components/ConnectionNotice/ConnectionNotice';
import { Header } from './components/Header/Header';
import { MarketTable } from './components/MarketTable/MarketTable';
import { StockPicker } from './components/StockSelect/StockPicker';
import { useSelectedStocks } from './hooks/useSelectedStocks';
import { marketClient } from './lib/market';

/**
 * The screen: header, stock selector, table.
 *
 * App owns exactly one piece of state: which stocks the user selected.
 *
 * - The list of all stocks belongs to the dropdown, which loads it from the
 *   server a page at a time (see StockPicker).
 * - Live prices are NOT React state at all. They live in the quote store,
 *   and each table cell reads its own value from it. That is why a price
 *   tick never re-renders App, the dropdown, the table or its rows.
 */
export default function App() {
  const { selected, toggle, remove, removeMany, clear } = useSelectedStocks();
  const labelId = useId();

  // Just the symbols, for the chips and for the server. useMemo keeps the
  // same array between renders unless the selection changed, so memoised
  // children and the effect below are not triggered needlessly.
  const symbols = useMemo(() => selected.map((stock) => stock.symbol), [selected]);

  // Tell the server which stocks to stream. An effect is the right tool for
  // keeping something outside React (the WebSocket) in step with state.
  useEffect(() => {
    marketClient.setSymbols(symbols);
  }, [symbols]);

  // A remembered selection can mention stocks this server does not have
  // (for example after STOCK_COUNT was lowered). The server says so, and
  // those are dropped. Returning the unsubscribe function is the cleanup.
  useEffect(() => marketClient.onSymbolsRejected(removeMany), [removeMany]);

  return (
    <div className="mw-page">
      <main className="mw-card">
        <Header />
        <section className="mw-toolbar">
          <span className="mw-toolbar__label" id={labelId}>
            Select Stocks
          </span>
          <StockPicker
            selected={symbols}
            onToggle={toggle}
            onRemove={remove}
            onClear={clear}
            labelledBy={labelId}
          />
        </section>
        <ConnectionNotice />
        <MarketTable stocks={selected} placeholder={NO_SELECTION} />
      </main>
    </div>
  );
}

/** Shown under the header row when no stock is selected. Created once. */
const NO_SELECTION = (
  <>
    <strong>No stocks selected</strong>
    <span>Pick one or more stocks from the list above to start watching them.</span>
  </>
);
