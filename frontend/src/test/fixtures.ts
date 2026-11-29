import type { Quote, StockInfo } from '../types/market';

export const STOCKS: StockInfo[] = [
  { symbol: 'RELIANCE', company: 'Reliance Industries' },
  { symbol: 'TCS', company: 'Tata Consultancy Services' },
  { symbol: 'HDFCBANK', company: 'HDFC Bank' },
  { symbol: 'INFY', company: 'Infosys' },
];

/** A complete quote with unremarkable values; override what a test cares about. */
export function makeQuote(symbol: string, overrides: Partial<Quote> = {}): Quote {
  const info = STOCKS.find((stock) => stock.symbol === symbol);
  return {
    symbol,
    company: info?.company ?? `${symbol} Ltd`,
    ltp: 100,
    change: 1,
    changePct: 1.01,
    open: 99.5,
    prevClose: 99,
    dayHigh: 101,
    dayLow: 98,
    volume: 1_250_000,
    high52w: 150,
    low52w: 50,
    bid: 99.95,
    bidQty: 120,
    ask: 100.05,
    askQty: 340,
    avgPrice: 99.8,
    turnover: 124_750_000,
    lastTradeTime: 1_700_000_000_000,
    ...overrides,
  };
}
