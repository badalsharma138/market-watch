import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { STOCKS } from '../../test/fixtures';
import { StockSelect, type StockSelectProps } from './StockSelect';

/** StockSelect is controlled, so the test owns the selection like App does. */
function Harness({ initial = ['RELIANCE', 'TCS'] }: { initial?: string[] }) {
  const [selected, setSelected] = useState(initial);
  return (
    <>
      <StockSelect
        options={STOCKS}
        selected={selected}
        onToggle={({ symbol }) =>
          setSelected((current) =>
            current.includes(symbol) ? current.filter((s) => s !== symbol) : [...current, symbol],
          )
        }
        onRemove={(symbol) => setSelected((current) => current.filter((s) => s !== symbol))}
        onClear={() => setSelected([])}
      />
      <output data-testid="selection">{selected.join(',')}</output>
    </>
  );
}

const selection = () => screen.getByTestId('selection').textContent;
const openButton = () => screen.getByRole('button', { name: /stock list/i });

describe('StockSelect', () => {
  it('shows a chip for each selected stock', () => {
    render(<Harness />);
    expect(screen.getByRole('button', { name: 'Remove RELIANCE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove TCS' })).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens a checklist that reflects the selection', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(openButton());

    const options = within(screen.getByRole('listbox')).getAllByRole('option');
    expect(options).toHaveLength(STOCKS.length);
    expect(screen.getByRole('option', { name: /RELIANCE/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('option', { name: /INFY/ })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('combobox')).toHaveFocus();
  });

  it('selects and deselects by clicking options, staying open for more', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(openButton());

    await user.click(screen.getByRole('option', { name: /INFY/ }));
    expect(selection()).toBe('RELIANCE,TCS,INFY');

    await user.click(screen.getByRole('option', { name: /RELIANCE/ }));
    expect(selection()).toBe('TCS,INFY');
    expect(screen.getByRole('listbox')).toBeInTheDocument();
  });

  it('removes a stock from its chip without opening the list', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Remove TCS' }));

    expect(selection()).toBe('RELIANCE');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('filters by symbol or company name', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(openButton());

    await user.type(screen.getByRole('combobox'), 'bank');
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['HDFCBANKHDFC Bank']);

    await user.clear(screen.getByRole('combobox'));
    await user.type(screen.getByRole('combobox'), 'consult');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /TCS/ })).toBeInTheDocument();

    await user.clear(screen.getByRole('combobox'));
    await user.type(screen.getByRole('combobox'), 'zzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText(/No stocks match/)).toBeInTheDocument();
  });

  it('works from the keyboard', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    openButton().focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('combobox')).toHaveFocus();

    // Options: RELIANCE, TCS, HDFCBANK, INFY. Move down twice and toggle.
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(selection()).toBe('RELIANCE,TCS,HDFCBANK');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();
  });

  it('closes on Escape from anywhere inside, and when focus moves away', async () => {
    const user = userEvent.setup();
    render(
      <>
        <Harness />
        <button type="button">Elsewhere</button>
      </>,
    );

    await user.click(openButton());
    screen.getByRole('button', { name: 'Clear all' }).focus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(openButton()).toHaveFocus();

    await user.click(openButton());
    // Search field -> Clear all -> the button outside the component.
    await user.tab();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('clears everything and closes on an outside click', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(openButton());

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(selection()).toBe('');
    expect(screen.getByText('Select stocks to watch')).toBeInTheDocument();

    await user.click(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  describe('with options loaded from a server', () => {
    /** Renders the component the way StockPicker does, with spies for the callbacks. */
    function renderServerMode(overrides: Partial<StockSelectProps> = {}) {
      const props = {
        options: STOCKS.slice(0, 2),
        selected: ['RELIANCE'],
        onToggle: vi.fn(),
        onRemove: vi.fn(),
        onClear: vi.fn(),
        onSearch: vi.fn(),
        onLoadMore: vi.fn(),
        onRetry: vi.fn(),
        onOpen: vi.fn(),
        hasMore: true,
        total: 120,
        ...overrides,
      } satisfies StockSelectProps;
      render(<StockSelect {...props} />);
      return props;
    }

    it('reports that it was opened, so the first page can be fetched lazily', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      expect(props.onOpen).not.toHaveBeenCalled();

      await user.click(openButton());

      expect(props.onOpen).toHaveBeenCalledTimes(1);
    });

    it('passes the search text up instead of filtering the options itself', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());

      await user.type(screen.getByRole('combobox'), 'zz');

      expect(props.onSearch).toHaveBeenLastCalledWith('zz');
      // The options handed in are shown as they are: the server did the matching.
      expect(screen.getAllByRole('option')).toHaveLength(2);
      expect(screen.getByText('1 selected · 120 matches')).toBeInTheDocument();
    });

    it('hands the whole stock, not just its symbol, to onToggle', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());

      await user.click(screen.getByRole('option', { name: /TCS/ }));

      expect(props.onToggle).toHaveBeenCalledWith({
        symbol: 'TCS',
        company: 'Tata Consultancy Services',
      });
    });

    it('shows how much is loaded and loads more from the button', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());

      expect(screen.getByText('1 selected · 120 stocks')).toBeInTheDocument();
      expect(screen.getByText('Showing 2 of 120')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Load more' }));

      expect(props.onLoadMore).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('combobox')).toHaveFocus();
    });

    it('loads more when the list is scrolled near its end', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());
      const list = screen.getByRole('listbox');
      // jsdom does no layout, so describe a 2000px list in a 300px window.
      Object.defineProperties(list, {
        scrollHeight: { value: 2000, configurable: true },
        clientHeight: { value: 300, configurable: true },
      });

      fireEvent.scroll(list, { target: { scrollTop: 500 } });
      expect(props.onLoadMore).not.toHaveBeenCalled();

      fireEvent.scroll(list, { target: { scrollTop: 1650 } });
      expect(props.onLoadMore).toHaveBeenCalledTimes(1);
    });

    it('scrolls back to the top when the search text changes', async () => {
      const user = userEvent.setup();
      renderServerMode();
      await user.click(openButton());
      const list = screen.getByRole('listbox');
      list.scrollTop = 900;

      await user.type(screen.getByRole('combobox'), 't');

      expect(list.scrollTop).toBe(0);
    });

    it('loads more when the keyboard moves past the last loaded option', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());

      await user.keyboard('{ArrowDown}');
      expect(props.onLoadMore).not.toHaveBeenCalled();
      await user.keyboard('{ArrowDown}');
      expect(props.onLoadMore).toHaveBeenCalledTimes(1);
    });

    it('does not ask for more while a page is loading or when there is none', async () => {
      const user = userEvent.setup();
      const props = renderServerMode({ status: 'loading-more' });
      await user.click(openButton());

      expect(screen.getByText('Loading more…')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
      await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
      expect(props.onLoadMore).not.toHaveBeenCalled();
    });

    it('shows loading, empty and error states', async () => {
      const user = userEvent.setup();
      const props = renderServerMode({ options: [], status: 'error', total: undefined });
      await user.click(openButton());

      expect(screen.getByRole('alert')).toHaveTextContent('Could not load stocks.');
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(props.onRetry).toHaveBeenCalledTimes(1);
    });

    it('says "Loading stocks…" before the first page arrives', async () => {
      const user = userEvent.setup();
      renderServerMode({ options: [], status: 'loading', total: undefined, hasMore: false });
      await user.click(openButton());

      expect(screen.getByText('Loading stocks…')).toBeInTheDocument();
      expect(screen.getByText('1 selected')).toBeInTheDocument();
    });

    it('clears the search when it closes, so it reopens on the full list', async () => {
      const user = userEvent.setup();
      const props = renderServerMode();
      await user.click(openButton());
      await user.type(screen.getByRole('combobox'), 'tata');

      await user.keyboard('{Escape}');

      expect(props.onSearch).toHaveBeenLastCalledWith('');
    });
  });
});
