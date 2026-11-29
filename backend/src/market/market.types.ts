/**
 * The data contract between the backend and the browser.
 *
 * `frontend/src/types/market.ts` mirrors this file. Keep the two in sync
 * when you add a field: they are the only place the two apps have to agree.
 */

/** Static facts about a stock. They never change while the server runs. */
export interface StockInfo {
  symbol: string;
  company: string;
}

/** Every value that the simulator moves. */
export interface LiveQuoteFields {
  /** Last traded price. */
  ltp: number;
  /** Absolute change against the previous close. */
  change: number;
  /** Percentage change against the previous close. */
  changePct: number;
  open: number;
  prevClose: number;
  dayHigh: number;
  dayLow: number;
  /** Shares traded today. */
  volume: number;
  high52w: number;
  low52w: number;
  bid: number;
  bidQty: number;
  ask: number;
  askQty: number;
  /** Volume-weighted average price of the day. */
  avgPrice: number;
  /** Value traded today, in rupees. */
  turnover: number;
  /** Epoch milliseconds of the last trade. */
  lastTradeTime: number;
}

export type LiveQuoteField = keyof LiveQuoteFields;

/** The full picture of one stock: sent once, when a client subscribes. */
export interface Quote extends StockInfo, LiveQuoteFields {}

/**
 * What changed for one stock in one tick. Only the fields that actually
 * moved are present, which keeps messages small and tells the browser
 * exactly which table cells need to repaint.
 */
export type QuoteDelta = { symbol: string } & Partial<LiveQuoteFields>;

/** All changes produced by one simulator tick. */
export interface TickBatch {
  /** Server time of the tick, epoch milliseconds. */
  ts: number;
  deltas: QuoteDelta[];
}

/* ------------------------------------------------------------------ */
/* WebSocket messages                                                  */
/* ------------------------------------------------------------------ */

/** Client -> server. The `{ event, data }` envelope is NestJS's convention. */
export type ClientMessage =
  | { event: 'subscribe'; data: { symbols: string[] } }
  | { event: 'unsubscribe'; data: { symbols: string[] } };

/** Server -> client. */
export type ServerMessage =
  | { type: 'snapshot'; ts: number; quotes: Quote[] }
  | { type: 'tick'; ts: number; updates: QuoteDelta[] }
  /** `symbols` lists the rejected symbols when the code is UNKNOWN_SYMBOL. */
  | { type: 'error'; code: ErrorCode; message: string; symbols?: string[] };

export type ErrorCode = 'BAD_REQUEST' | 'UNKNOWN_SYMBOL' | 'SUBSCRIPTION_LIMIT';
