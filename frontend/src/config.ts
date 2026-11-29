/**
 * Runtime configuration.
 *
 * By default the app talks to its own origin: in development Vite proxies
 * `/api` and `/ws` to the backend (see `vite.config.ts`), so no URL needs to
 * be configured and the page also works from a phone on the same network.
 * Set VITE_API_URL / VITE_WS_URL (see `.env.example`) to point elsewhere.
 */
import type { StockInfo } from './types/market';

const env = import.meta.env;

function defaultWsUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${window.location.host}/ws`;
}

/** Base URL of the REST API, without a trailing slash. Empty = same origin. */
export const API_BASE_URL: string = (env.VITE_API_URL ?? '').replace(/\/$/, '');

/** WebSocket endpoint that streams quotes. */
export const WS_URL: string = env.VITE_WS_URL || defaultWsUrl();

/** Stocks shown on a first visit. Matches the reference design. */
export const DEFAULT_STOCKS: readonly StockInfo[] = [
  { symbol: 'RELIANCE', company: 'Reliance Industries' },
  { symbol: 'TCS', company: 'Tata Consultancy Services' },
  { symbol: 'HDFCBANK', company: 'HDFC Bank' },
  { symbol: 'INFY', company: 'Infosys' },
  { symbol: 'ICICIBANK', company: 'ICICI Bank' },
  { symbol: 'SBIN', company: 'State Bank of India' },
  { symbol: 'BHARTIARTL', company: 'Bharti Airtel' },
  { symbol: 'ITC', company: 'ITC Limited' },
  { symbol: 'KOTAKBANK', company: 'Kotak Mahindra Bank' },
];

/** Where the user's selection is remembered between visits. */
export const SELECTION_STORAGE_KEY = 'market-watch:selected-stocks';

/** How many stocks the dropdown asks the server for at a time. */
export const STOCK_PAGE_SIZE = 50;

/** How long to wait after the last keystroke before searching on the server. */
export const SEARCH_DEBOUNCE_MS = 250;

/** Below this width the table switches to its compact (phone) column sizes. */
export const COMPACT_MEDIA_QUERY = '(max-width: 640px)';
