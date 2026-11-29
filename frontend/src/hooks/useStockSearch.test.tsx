import { act, renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';
import type { Page, StockInfo } from '../types/market';
import { useStockSearch } from './useStockSearch';

const PAGE_SIZE = 3;

/** 8 stocks: AAA1..AAA4 ("Alpha n") and BBB5..BBB8 ("Beta n"). */
const CATALOG: StockInfo[] = Array.from({ length: 8 }, (_, i) => ({
  symbol: `${i < 4 ? 'AAA' : 'BBB'}${i + 1}`,
  company: `${i < 4 ? 'Alpha' : 'Beta'} ${i + 1}`,
}));

/** Answers like the real endpoint, from the small catalogue above. */
function pageFor(url: string): Page<StockInfo> {
  const params = new URL(url, 'http://test').searchParams;
  const page = Number(params.get('page'));
  const limit = Number(params.get('limit'));
  const search = (params.get('search') ?? '').toLowerCase();
  const matches = CATALOG.filter((stock) =>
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

describe('useStockSearch', () => {
  let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;
  const requestedUrls = () => fetchMock.mock.calls.map(([url]) => url);
  const symbols = (options: readonly StockInfo[]) => options.map((stock) => stock.symbol);
  /** Lets pending promises (the mocked fetch) settle inside React's act(). */
  const settle = () => act(async () => {});

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn(async (url: string) => Response.json(pageFor(url)));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('waits until it is enabled before asking the server', async () => {
    const { result, rerender } = renderHook(({ enabled }) => useStockSearch(enabled, PAGE_SIZE), {
      initialProps: { enabled: false },
    });
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.status).toBe('loading');

    rerender({ enabled: true });
    await settle();

    expect(requestedUrls()).toEqual(['/api/stocks?page=1&limit=3']);
    expect(symbols(result.current.options)).toEqual(['AAA1', 'AAA2', 'AAA3']);
    expect(result.current).toMatchObject({ status: 'ready', total: 8, hasMore: true });
  });

  it('appends later pages until the server has no more', async () => {
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();

    act(() => result.current.loadMore());
    expect(result.current.status).toBe('loading-more');
    await settle();
    expect(symbols(result.current.options)).toEqual([
      'AAA1',
      'AAA2',
      'AAA3',
      'AAA4',
      'BBB5',
      'BBB6',
    ]);

    act(() => result.current.loadMore());
    await settle();
    expect(result.current.options).toHaveLength(8);
    expect(result.current.hasMore).toBe(false);

    // Nothing left: asking again does not send a request.
    act(() => result.current.loadMore());
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('requests the next page once for a burst of loadMore calls', async () => {
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();

    act(() => {
      result.current.loadMore();
      result.current.loadMore();
      result.current.loadMore();
    });
    await settle();

    expect(requestedUrls()).toEqual(['/api/stocks?page=1&limit=3', '/api/stocks?page=2&limit=3']);
    expect(result.current.options).toHaveLength(6);
  });

  it('searches on the server after a pause in typing, starting again from page 1', async () => {
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();
    act(() => result.current.loadMore());
    await settle();
    fetchMock.mockClear();

    act(() => {
      result.current.search('b');
      result.current.search('be');
      result.current.search('beta');
    });
    act(() => vi.advanceTimersByTime(200));
    expect(fetchMock).not.toHaveBeenCalled(); // still inside the pause

    act(() => vi.advanceTimersByTime(100));
    await settle();

    expect(requestedUrls()).toEqual(['/api/stocks?page=1&limit=3&search=beta']);
    expect(symbols(result.current.options)).toEqual(['BBB5', 'BBB6', 'BBB7']);
    expect(result.current).toMatchObject({ total: 4, hasMore: true });
  });

  it('applies an emptied search at once', async () => {
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();
    act(() => result.current.search('beta'));
    act(() => vi.advanceTimersByTime(300));
    await settle();
    fetchMock.mockClear();

    act(() => result.current.search(''));
    await settle();

    expect(requestedUrls()).toEqual(['/api/stocks?page=1&limit=3']);
    expect(result.current.total).toBe(8);
  });

  it('ignores a slow answer to a search the user has already replaced', async () => {
    let releaseSlow: (response: Response) => void = () => {};
    fetchMock.mockImplementation((url: string) =>
      url.includes('search=alpha')
        ? new Promise<Response>((resolve) => (releaseSlow = resolve))
        : Promise.resolve(Response.json(pageFor(url))),
    );
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();

    act(() => result.current.search('alpha'));
    act(() => vi.advanceTimersByTime(300));
    act(() => result.current.search('beta'));
    act(() => vi.advanceTimersByTime(300));
    await settle();
    expect(symbols(result.current.options)).toEqual(['BBB5', 'BBB6', 'BBB7']);

    // The answer for "alpha" finally arrives, too late to matter.
    releaseSlow(Response.json(pageFor('/api/stocks?page=1&limit=3&search=alpha')));
    await settle();

    expect(symbols(result.current.options)).toEqual(['BBB5', 'BBB6', 'BBB7']);
  });

  it('reports a failure, keeps what was loaded, and retries on request', async () => {
    const { result } = renderHook(() => useStockSearch(true, PAGE_SIZE));
    await settle();

    fetchMock.mockResolvedValueOnce(new Response('nope', { status: 502 }));
    act(() => result.current.loadMore());
    await settle();

    expect(result.current).toMatchObject({ status: 'error', error: 'Server replied 502' });
    expect(result.current.options).toHaveLength(3);

    act(() => result.current.retry());
    await settle();

    expect(result.current).toMatchObject({ status: 'ready', error: undefined });
    expect(result.current.options).toHaveLength(6);
    expect(requestedUrls().at(-1)).toBe('/api/stocks?page=2&limit=3');
  });
});
