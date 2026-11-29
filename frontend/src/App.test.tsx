import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Mock } from 'vitest';
import App from './App';
import { SELECTION_STORAGE_KEY } from './config';
import type { Page, StockInfo } from './types/market';

/** A 120-stock server: the nine defaults are not on its first page of results for "extra". */
const SERVER_STOCKS: StockInfo[] = [
  { symbol: 'RELIANCE', company: 'Reliance Industries' },
  { symbol: 'TCS', company: 'Tata Consultancy Services' },
  ...Array.from({ length: 118 }, (_, i) => ({
    symbol: `EXTRA${i + 1}`,
    company: `Extra Company ${i + 1}`,
  })),
];

function pageFor(url: string): Page<StockInfo> {
  const params = new URL(url, 'http://test').searchParams;
  const page = Number(params.get('page'));
  const limit = Number(params.get('limit'));
  const search = (params.get('search') ?? '').toLowerCase();
  const matches = SERVER_STOCKS.filter((stock) =>
    (stock.symbol + stock.company).toLowerCase().includes(search),
  );
  const start = (page - 1) * limit;
  return {
    items: matches.slice(start, start + limit),
    page,
    limit,
    total: matches.length,
    totalPages: Math.ceil(matches.length / limit),
    hasMore: start + limit < matches.length,
  };
}

describe('App', () => {
  let fetchMock: Mock<(url: string) => Promise<Response>>;
  const rowSymbols = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => Response.json(pageFor(url)));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the selected stocks straight away, without loading the stock list', () => {
    render(<App />);

    expect(rowSymbols()).toEqual([
      'RELIANCE',
      'TCS',
      'HDFCBANK',
      'INFY',
      'ICICIBANK',
      'SBIN',
      'BHARTIARTL',
      'ITC',
      'KOTAKBANK',
    ]);
    expect(screen.getByText('Kotak Mahindra Bank')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads the stock list a page at a time once the dropdown is opened', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /open stock list/i }));

    expect(await screen.findAllByRole('option')).toHaveLength(50);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/stocks?page=1&limit=50',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText('9 selected · 120 stocks')).toBeInTheDocument();
    expect(screen.getByText('Showing 50 of 120')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('Extra Company 98')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(100);
    expect(fetchMock).toHaveBeenLastCalledWith('/api/stocks?page=2&limit=50', expect.anything());
  });

  it('adds a stock found by server-side search, with its company name, and remembers it', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: /open stock list/i }));
    await screen.findAllByRole('option');

    await user.type(screen.getByRole('combobox'), 'extra117');
    await user.click(await screen.findByText('Extra Company 117'));

    expect(rowSymbols().at(-1)).toBe('EXTRA117');
    const row = screen.getByRole('rowheader', { name: 'EXTRA117' }).closest('tr')!;
    expect(within(row).getByText('Extra Company 117')).toBeInTheDocument();

    const saved = JSON.parse(window.localStorage.getItem(SELECTION_STORAGE_KEY)!) as StockInfo[];
    expect(saved.at(-1)).toEqual({ symbol: 'EXTRA117', company: 'Extra Company 117' });
  });

  it('removes a row when its chip is removed, and shows a hint when nothing is selected', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(
      SELECTION_STORAGE_KEY,
      JSON.stringify([{ symbol: 'TCS', company: 'Tata Consultancy Services' }]),
    );
    render(<App />);
    expect(rowSymbols()).toEqual(['TCS']);

    await user.click(screen.getByRole('button', { name: 'Remove TCS' }));

    expect(screen.queryAllByRole('rowheader')).toHaveLength(0);
    expect(screen.getByText('No stocks selected')).toBeInTheDocument();
  });
});
