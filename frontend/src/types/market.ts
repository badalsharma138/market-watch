/**
 * The data contract with the backend.
 *
 * This mirrors `backend/src/market/market.types.ts`. If you add a field on
 * the server, add it here too: these two files are the only place the two
 * apps have to agree.
 */

/** Static facts about a stock. */
export interface StockInfo {
  symbol: string;
  company: string;
}

/** Every value the server keeps moving. */
export interface LiveQuoteFields {
  ltp: number;
  change: number;
  changePct: number;
  open: number;
  prevClose: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  high52w: number;
  low52w: number;
  bid: number;
  bidQty: number;
  ask: number;
  askQty: number;
  avgPrice: number;
  turnover: number;
  lastTradeTime: number;
}

export type LiveQuoteField = keyof LiveQuoteFields;

/** Full state of one stock, sent once when we subscribe. */
export interface Quote extends StockInfo, LiveQuoteFields {}

/** Only the fields that changed for one stock in one tick. */
export type QuoteDelta = { symbol: string } & Partial<LiveQuoteFields>;

/** Messages the server pushes over the WebSocket. */
export type ServerMessage =
  | { type: 'snapshot'; ts: number; quotes: Quote[] }
  | { type: 'tick'; ts: number; updates: QuoteDelta[] }
  /** `symbols` lists the rejected symbols when the code is UNKNOWN_SYMBOL. */
  | { type: 'error'; code: string; message: string; symbols?: string[] };

/** Messages we send to the server. */
export type ClientMessage =
  | { event: 'subscribe'; data: { symbols: string[] } }
  | { event: 'unsubscribe'; data: { symbols: string[] } };

/** One page of a longer list, as returned by `GET /api/stocks`. */
export interface Page<T> {
  items: T[];
  /** 1-based page number. */
  page: number;
  limit: number;
  /** Number of items across all pages (after any search filter). */
  total: number;
  totalPages: number;
  /** True when a later page exists. */
  hasMore: boolean;
}
