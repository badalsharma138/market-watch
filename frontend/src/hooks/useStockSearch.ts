import { useCallback, useEffect, useRef, useState } from 'react';
import { SEARCH_DEBOUNCE_MS, STOCK_PAGE_SIZE } from '../config';
import { fetchStockPage } from '../lib/stocksApi';
import type { StockInfo } from '../types/market';

export type StockSearchStatus = 'loading' | 'loading-more' | 'ready' | 'error';

export interface StockSearch {
  /** Stocks loaded so far for the current search, in server order. */
  options: readonly StockInfo[];
  /** How many stocks match in total, once the server has answered. */
  total: number | undefined;
  /** True when the server has further pages for this search. */
  hasMore: boolean;
  status: StockSearchStatus;
  error: string | undefined;
  /** Sets the search text. The request is sent after a short pause in typing. */
  search: (text: string) => void;
  /** Appends the next page. Safe to call repeatedly. */
  loadMore: () => void;
  /** Repeats the request that failed. */
  retry: () => void;
}

/** What to ask the server for. Changing it triggers a fetch. */
interface Request {
  search: string;
  page: number;
  /** Bumped by `retry` to repeat an identical request. */
  attempt: number;
}

/** The latest answer from the server. */
interface Result {
  items: readonly StockInfo[];
  total: number | undefined;
  hasMore: boolean;
  error: string | undefined;
  /** The request this answer belongs to; undefined before the first answer. */
  answers: Request | undefined;
}

const INITIAL_REQUEST: Request = { search: '', page: 1, attempt: 0 };
const INITIAL_RESULT: Result = {
  items: [],
  total: undefined,
  hasMore: false,
  error: undefined,
  answers: undefined,
};

/**
 * The stock list for the dropdown, loaded from the server one page at a
 * time, with searching done by the server.
 *
 * The idea: keep a small `request` object in state ({ search, page }) and
 * let ONE effect turn it into a fetch, storing the answer in `result`. Typing changes `search` and resets
 * `page` to 1; scrolling to the end raises `page`. Whenever `request`
 * changes, the effect's cleanup aborts the previous fetch, so a slow answer
 * for an old search can never overwrite a newer one.
 *
 * @param enabled  pass false to hold off the first request (for example
 *                 until the dropdown is opened for the first time)
 */
export function useStockSearch(enabled = true, pageSize = STOCK_PAGE_SIZE): StockSearch {
  const [request, setRequest] = useState<Request>(INITIAL_REQUEST);
  const [result, setResult] = useState<Result>(INITIAL_RESULT);
  const debounceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();

    fetchStockPage(
      { page: request.page, limit: pageSize, search: request.search },
      controller.signal,
    )
      .then((page) => {
        if (controller.signal.aborted) return;
        setResult((previous) => ({
          // Page 1 replaces the list; later pages are added to the end.
          items: request.page === 1 ? page.items : [...previous.items, ...page.items],
          total: page.total,
          hasMore: page.hasMore,
          error: undefined,
          answers: request,
        }));
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        // Keep what was loaded; only record that this request failed.
        setResult((previous) => ({
          ...previous,
          error: error instanceof Error ? error.message : 'Could not load stocks',
          answers: request,
        }));
      });

    return () => controller.abort();
  }, [enabled, request, pageSize]);

  // The status is worked out, not stored. We are "loading" exactly when the
  // latest answer is for an older request than the current one. Deriving it
  // during render means there is no second piece of state to keep in step,
  // and what is on screen stays visible while the next answer is on its way.
  const pending = result.answers !== request;
  const status: StockSearchStatus = pending
    ? request.page === 1
      ? 'loading'
      : 'loading-more'
    : result.error
      ? 'error'
      : 'ready';

  // Stop a pending debounce timer if the component goes away.
  useEffect(() => () => clearTimeout(debounceTimer.current), []);

  const search = useCallback((text: string) => {
    const next = text.trim();
    const apply = () =>
      setRequest((current) =>
        current.search === next ? current : { search: next, page: 1, attempt: current.attempt },
      );

    clearTimeout(debounceTimer.current);
    // Debouncing: wait until typing pauses, so "relia" sends one request,
    // not five. Clearing the field is applied at once.
    if (next === '') apply();
    else debounceTimer.current = setTimeout(apply, SEARCH_DEBOUNCE_MS);
  }, []);

  const canLoadMore = status === 'ready' && result.hasMore;
  const nextPage = request.page + 1;
  const loadMore = useCallback(() => {
    if (!canLoadMore) return;
    // Setting an absolute page number (not "page + 1" inside the updater)
    // makes a burst of calls, such as several scroll events, ask for the
    // same next page once instead of skipping ahead.
    setRequest((current) => (current.page === nextPage ? current : { ...current, page: nextPage }));
  }, [canLoadMore, nextPage]);

  const retry = useCallback(() => {
    setRequest((current) => ({ ...current, attempt: current.attempt + 1 }));
  }, []);

  return {
    options: result.items,
    total: result.total,
    hasMore: result.hasMore,
    status,
    error: pending ? undefined : result.error,
    search,
    loadMore,
    retry,
  };
}
