import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Mock } from 'vitest';
import { quoteStore } from '../../lib/market';
import { makeQuote, STOCKS } from '../../test/fixtures';
import type { QuoteDelta } from '../../types/market';
import { COLUMNS, type ColumnDef } from './columns';
import { MarketTable } from './MarketTable';

/**
 * Wraps the `render` function of every live column in a spy. A LiveCell
 * calls it exactly once per render, so the call count IS the number of
 * times cells of that column rendered.
 */
function instrumentColumns() {
  const renders = new Map<string, Mock<(text: string) => unknown>>();
  const columns = COLUMNS.map((column): ColumnDef => {
    if (column.kind !== 'live') return column;
    const original = column.render;
    const spy = vi.fn((text: string) => (original ? original(text) : text));
    renders.set(column.id, spy);
    return { ...column, render: spy };
  });

  const totalRenders = () =>
    [...renders.values()].reduce((sum, spy) => sum + spy.mock.calls.length, 0);
  const reset = () => renders.forEach((spy) => spy.mockClear());
  const rendersOf = (columnId: string) => renders.get(columnId)!.mock.calls.map(([text]) => text);

  return { columns, totalRenders, reset, rendersOf };
}

function tick(updates: QuoteDelta[]) {
  act(() => {
    quoteStore.queueUpdates(updates, Date.now());
    quoteStore.flush();
  });
}

function rowOf(symbol: string): HTMLElement {
  return screen.getByRole('rowheader', { name: symbol }).closest('tr')!;
}

describe('MarketTable', () => {
  it('shows a row per stock with formatted live values', () => {
    render(<MarketTable stocks={STOCKS.slice(0, 2)} />);
    act(() => {
      quoteStore.applySnapshot([
        makeQuote('RELIANCE', { ltp: 1425.6, changePct: 2.35, volume: 12_500_000 }),
        makeQuote('TCS', { ltp: 3467.8, changePct: -1.21 }),
      ]);
    });

    const reliance = within(rowOf('RELIANCE'));
    expect(reliance.getByText('Reliance Industries')).toBeInTheDocument();
    expect(reliance.getByText('₹ 1,425.60')).toBeInTheDocument();
    expect(reliance.getByText('+2.35%')).toBeInTheDocument();
    expect(reliance.getByText('12.5M')).toBeInTheDocument();
    expect(within(rowOf('TCS')).getByText('-1.21%')).toBeInTheDocument();
  });

  it('shows a placeholder until the first data arrives', () => {
    render(<MarketTable stocks={STOCKS.slice(0, 1)} />);
    expect(within(rowOf('RELIANCE')).getAllByText('—').length).toBeGreaterThan(5);
  });

  it('re-renders only the single cell whose value changed', () => {
    const { columns, totalRenders, reset, rendersOf } = instrumentColumns();
    render(<MarketTable stocks={STOCKS} columns={columns} />);
    act(() => quoteStore.applySnapshot(STOCKS.map((stock) => makeQuote(stock.symbol))));
    reset();

    tick([{ symbol: 'TCS', ltp: 3500 }]);

    expect(totalRenders()).toBe(1);
    expect(rendersOf('ltp')).toEqual(['₹ 3,500.00']);
    expect(within(rowOf('TCS')).getByText('₹ 3,500.00')).toBeInTheDocument();
  });

  it('renders one cell per changed value across several stocks in one tick', () => {
    const { columns, totalRenders, reset, rendersOf } = instrumentColumns();
    render(<MarketTable stocks={STOCKS} columns={columns} />);
    act(() => quoteStore.applySnapshot(STOCKS.map((stock) => makeQuote(stock.symbol))));
    reset();

    tick([
      { symbol: 'RELIANCE', ltp: 1430, changePct: 2.4, dayHigh: 1430 },
      { symbol: 'INFY', ltp: 1520 },
    ]);

    expect(totalRenders()).toBe(4);
    expect(rendersOf('ltp').sort()).toEqual(['₹ 1,430.00', '₹ 1,520.00']);
    expect(rendersOf('changePct')).toEqual(['+2.40%']);
    expect(rendersOf('dayHigh')).toEqual(['₹ 1,430.00']);
    expect(rendersOf('volume')).toEqual([]);
  });

  it('skips a cell when the new value would display the same text', () => {
    const { columns, totalRenders, reset } = instrumentColumns();
    render(<MarketTable stocks={STOCKS} columns={columns} />);
    act(() =>
      quoteStore.applySnapshot(
        STOCKS.map((stock) => makeQuote(stock.symbol, { volume: 12_500_000 })),
      ),
    );
    reset();

    // 12,500,000 -> 12,519,255 is still "12.5M".
    tick([{ symbol: 'TCS', volume: 12_519_255 }]);
    expect(totalRenders()).toBe(0);

    tick([{ symbol: 'TCS', volume: 12_650_000 }]);
    expect(totalRenders()).toBe(1);
    expect(within(rowOf('TCS')).getByText('12.7M')).toBeInTheDocument();
  });

  it('does not re-render existing rows when a stock is added or removed', () => {
    const { columns, totalRenders, reset } = instrumentColumns();
    const liveColumnCount = columns.filter((column) => column.kind === 'live').length;
    const { rerender } = render(<MarketTable stocks={STOCKS.slice(0, 3)} columns={columns} />);
    act(() => quoteStore.applySnapshot(STOCKS.map((stock) => makeQuote(stock.symbol))));
    const relianceRow = rowOf('RELIANCE');
    reset();

    // Add a fourth stock: only the new row's cells render.
    rerender(<MarketTable stocks={STOCKS} columns={columns} />);
    expect(totalRenders()).toBe(liveColumnCount);
    expect(rowOf('INFY')).toBeInTheDocument();
    reset();

    // Remove one from the middle: nothing renders, and the others keep their DOM nodes.
    rerender(
      <MarketTable stocks={STOCKS.filter((stock) => stock.symbol !== 'TCS')} columns={columns} />,
    );
    expect(totalRenders()).toBe(0);
    expect(screen.queryByRole('rowheader', { name: 'TCS' })).not.toBeInTheDocument();
    expect(rowOf('RELIANCE')).toBe(relianceRow);
  });

  it('pins the first three columns with cumulative left offsets', () => {
    render(<MarketTable stocks={STOCKS.slice(0, 1)} />);
    const headers = screen.getAllByRole('columnheader');

    expect(headers.slice(0, 3).map((th) => th.textContent)).toEqual(['Symbol', 'Company', 'LTP']);
    expect(headers.slice(0, 3).every((th) => th.classList.contains('is-sticky'))).toBe(true);
    expect(headers.slice(0, 3).map((th) => th.style.left)).toEqual(['0px', '108px', '266px']);
    expect(headers[3].classList.contains('is-sticky')).toBe(false);

    const cells = [...rowOf('RELIANCE').children] as HTMLElement[];
    expect(cells.slice(0, 3).map((cell) => cell.style.left)).toEqual(['0px', '108px', '266px']);
  });

  it('sorts by symbol: ascending, descending, then back to selection order', async () => {
    const user = userEvent.setup();
    render(<MarketTable stocks={STOCKS} />);
    const order = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);
    const header = screen.getByRole('columnheader', { name: /symbol/i });
    const button = within(header).getByRole('button');

    expect(order()).toEqual(['RELIANCE', 'TCS', 'HDFCBANK', 'INFY']);

    await user.click(button);
    expect(order()).toEqual(['HDFCBANK', 'INFY', 'RELIANCE', 'TCS']);
    expect(header).toHaveAttribute('aria-sort', 'ascending');

    await user.click(button);
    expect(order()).toEqual(['TCS', 'RELIANCE', 'INFY', 'HDFCBANK']);
    expect(header).toHaveAttribute('aria-sort', 'descending');

    await user.click(button);
    expect(order()).toEqual(['RELIANCE', 'TCS', 'HDFCBANK', 'INFY']);
    expect(header).toHaveAttribute('aria-sort', 'none');
  });

  it('sorts by a live value', async () => {
    const user = userEvent.setup();
    render(<MarketTable stocks={STOCKS} />);
    act(() =>
      quoteStore.applySnapshot([
        makeQuote('RELIANCE', { ltp: 1425 }),
        makeQuote('TCS', { ltp: 3467 }),
        makeQuote('HDFCBANK', { ltp: 1892 }),
        makeQuote('INFY', { ltp: 1523 }),
      ]),
    );
    const order = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);

    await user.click(
      within(screen.getByRole('columnheader', { name: /ltp/i })).getByRole('button'),
    );
    expect(order()).toEqual(['RELIANCE', 'INFY', 'HDFCBANK', 'TCS']);
  });

  it('shows the placeholder message when there are no rows', () => {
    render(<MarketTable stocks={[]} placeholder={<span>No stocks selected</span>} />);
    expect(screen.getByText('No stocks selected')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').length).toBe(COLUMNS.length);
  });
});
