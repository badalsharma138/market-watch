import type { LiveQuoteField, Quote, QuoteDelta } from '../types/market';

type Listener = () => void;
type Schedule = (callback: () => void) => void;

/** Runs the callback just before the browser paints its next frame. */
const scheduleFrame: Schedule = (callback) => {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(callback);
  else setTimeout(callback, 16);
};

/**
 * Holds the latest quote of every watched stock, OUTSIDE of React.
 *
 * Why not `useState`? With quotes in React state, each price tick would
 * re-render the component that owns the state and everything below it: the
 * whole table, many times a second.
 *
 * Here instead, each table cell subscribes to exactly one value, addressed
 * by (symbol, field). When RELIANCE's `ltp` changes, only the listeners
 * registered for ("RELIANCE", "ltp") are called, so only that one cell
 * re-renders. Cells connect to this store with React's
 * `useSyncExternalStore` hook (see `hooks/useQuoteText.ts`).
 *
 * Updates are also batched per animation frame: several WebSocket messages
 * arriving within one 16 ms frame are merged and applied together, so the
 * screen never does more work than it can show.
 */
export class QuoteStore {
  private readonly quotes = new Map<string, Quote>();
  /** symbol -> field -> the cells showing that value. */
  private readonly cellListeners = new Map<string, Map<LiveQuoteField, Set<Listener>>>();
  private readonly tickListeners = new Set<Listener>();
  /** Changes received but not applied yet, merged per symbol. */
  private readonly pending = new Map<string, QuoteDelta>();
  private pendingTickAt: number | undefined;
  private lastTickAt: number | undefined;
  private frameRequested = false;
  private readonly schedule: Schedule;

  constructor(schedule: Schedule = scheduleFrame) {
    this.schedule = schedule;
  }

  /* ---------------------------- reading ---------------------------- */

  getField(symbol: string, field: LiveQuoteField): number | undefined {
    return this.quotes.get(symbol)?.[field];
  }

  /** Server time of the most recent tick shown on screen. */
  getLastTickAt(): number | undefined {
    return this.lastTickAt;
  }

  /* -------------------------- subscribing -------------------------- */

  /**
   * Calls `listener` whenever this one value changes.
   * Returns a function that stops listening (React calls it on unmount).
   */
  subscribeCell(symbol: string, field: LiveQuoteField, listener: Listener): () => void {
    let fields = this.cellListeners.get(symbol);
    if (!fields) {
      fields = new Map();
      this.cellListeners.set(symbol, fields);
    }
    let listeners = fields.get(field);
    if (!listeners) {
      listeners = new Set();
      fields.set(field, listeners);
    }
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) fields.delete(field);
      if (fields.size === 0) this.cellListeners.delete(symbol);
    };
  }

  /** Calls `listener` whenever a new tick has been applied. */
  subscribeTick(listener: Listener): () => void {
    this.tickListeners.add(listener);
    return () => {
      this.tickListeners.delete(listener);
    };
  }

  /* ---------------------------- writing ---------------------------- */

  /** Replaces the full state of the given stocks (sent after subscribing). */
  applySnapshot(quotes: readonly Quote[]): void {
    // Anything still queued is older than the snapshot: apply it first so
    // it cannot overwrite fresher values afterwards.
    this.flush();
    for (const quote of quotes) {
      if (this.quotes.has(quote.symbol)) {
        this.applyDelta(quote);
      } else {
        this.quotes.set(quote.symbol, { ...quote });
        this.notifySymbol(quote.symbol);
      }
    }
  }

  /**
   * Queues changes and applies them on the next animation frame.
   * If a value changes twice before the frame, only the latest survives.
   */
  queueUpdates(updates: readonly QuoteDelta[], tickAt?: number): void {
    for (const update of updates) {
      const queued = this.pending.get(update.symbol);
      if (queued) Object.assign(queued, update);
      else this.pending.set(update.symbol, { ...update });
    }
    if (tickAt !== undefined) this.pendingTickAt = tickAt;

    if (!this.frameRequested) {
      this.frameRequested = true;
      this.schedule(this.flush);
    }
  }

  /** Applies everything that is queued. An arrow function so it keeps `this`. */
  flush = (): void => {
    this.frameRequested = false;
    for (const delta of this.pending.values()) this.applyDelta(delta);
    this.pending.clear();

    if (this.pendingTickAt !== undefined) {
      this.lastTickAt = this.pendingTickAt;
      this.pendingTickAt = undefined;
      for (const listener of this.tickListeners) listener();
    }
  };

  /** Forgets stocks the user stopped watching. */
  remove(symbols: Iterable<string>): void {
    for (const symbol of symbols) {
      this.pending.delete(symbol);
      if (this.quotes.delete(symbol)) this.notifySymbol(symbol);
    }
  }

  /** Empties the store. Used by tests. */
  reset(): void {
    const symbols = [...this.quotes.keys()];
    this.pending.clear();
    this.pendingTickAt = undefined;
    this.lastTickAt = undefined;
    this.remove(symbols);
    for (const listener of this.tickListeners) listener();
  }

  /* ---------------------------- internal --------------------------- */

  /**
   * The heart of the performance story: compare each incoming value with
   * the stored one and notify a cell only if its value really changed.
   */
  private applyDelta(delta: QuoteDelta): void {
    const quote = this.quotes.get(delta.symbol);
    // A tick for a stock we no longer watch (it was on its way when the
    // user deselected it): ignore.
    if (!quote) return;

    const fields = this.cellListeners.get(delta.symbol);
    for (const key in delta) {
      if (key === 'symbol' || key === 'company') continue;
      const field = key as LiveQuoteField;
      const value = delta[field];
      if (value === undefined || quote[field] === value) continue;

      quote[field] = value;
      const listeners = fields?.get(field);
      if (listeners) for (const listener of listeners) listener();
    }
  }

  private notifySymbol(symbol: string): void {
    const fields = this.cellListeners.get(symbol);
    if (!fields) return;
    for (const listeners of fields.values()) {
      for (const listener of listeners) listener();
    }
  }
}
