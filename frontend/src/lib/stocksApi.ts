import { API_BASE_URL } from '../config';
import type { Page, StockInfo } from '../types/market';

export interface StockPageQuery {
  /** 1-based page number. */
  page: number;
  limit: number;
  /** Matches symbol or company name. Empty means "everything". */
  search?: string;
}

/**
 * Fetches one page of the stock list.
 *
 * The server never sends the whole catalogue at once: it returns `limit`
 * stocks plus `total` and `hasMore`, and the caller asks for the next page
 * when it needs it. Pass an AbortSignal to cancel a request that is no
 * longer wanted (the user typed something else, or the component unmounted).
 */
export async function fetchStockPage(
  { page, limit, search }: StockPageQuery,
  signal?: AbortSignal,
): Promise<Page<StockInfo>> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (search) params.set('search', search);

  const response = await fetch(`${API_BASE_URL}/api/stocks?${params}`, { signal });
  if (!response.ok) throw new Error(`Server replied ${response.status}`);
  return (await response.json()) as Page<StockInfo>;
}
