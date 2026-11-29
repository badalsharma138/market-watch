import { makeQuote } from '../test/fixtures';
import { MarketClient } from './marketClient';
import { QuoteStore } from './quoteStore';

/** Stands in for the browser's WebSocket so no network is needed. */
class FakeSocket {
  static instances: FakeSocket[] = [];
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  readyState = FakeSocket.CONNECTING;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  readonly url: string;

  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = FakeSocket.CLOSED;
  }

  // --- helpers to play the server's part ---
  open() {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }

  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }

  drop() {
    this.readyState = FakeSocket.CLOSED;
    this.onclose?.();
  }
}

const latest = () => FakeSocket.instances.at(-1)!;

describe('MarketClient', () => {
  let store: QuoteStore;
  let client: MarketClient;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    store = new QuoteStore((callback) => callback());
    client = new MarketClient('ws://test/ws', store);
  });

  afterEach(() => {
    client.stop();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('subscribes to the wanted symbols once connected', () => {
    client.setSymbols(['TCS', 'INFY']);
    client.start();
    expect(client.getStatus()).toBe('connecting');
    expect(latest().sent).toEqual([]);

    latest().open();

    expect(client.getStatus()).toBe('live');
    expect(latest().sent).toEqual([{ event: 'subscribe', data: { symbols: ['TCS', 'INFY'] } }]);
  });

  it('sends only the difference when the selection changes', () => {
    client.start();
    latest().open();
    client.setSymbols(['TCS', 'INFY']);
    latest().sent.length = 0;

    client.setSymbols(['INFY', 'ITC']);

    expect(latest().sent).toEqual([
      { event: 'unsubscribe', data: { symbols: ['TCS'] } },
      { event: 'subscribe', data: { symbols: ['ITC'] } },
    ]);
  });

  it('feeds snapshots and ticks into the store, and drops removed stocks', () => {
    client.setSymbols(['TCS', 'INFY']);
    client.start();
    latest().open();

    latest().receive({ type: 'snapshot', ts: 1, quotes: [makeQuote('TCS'), makeQuote('INFY')] });
    latest().receive({ type: 'tick', ts: 2, updates: [{ symbol: 'TCS', ltp: 123 }] });
    expect(store.getField('TCS', 'ltp')).toBe(123);
    expect(store.getLastTickAt()).toBe(2);

    client.setSymbols(['INFY']);
    expect(store.getField('TCS', 'ltp')).toBeUndefined();

    // A tick that was already on its way for the removed stock is ignored.
    latest().receive({ type: 'tick', ts: 3, updates: [{ symbol: 'TCS', ltp: 999 }] });
    expect(store.getField('TCS', 'ltp')).toBeUndefined();
  });

  it('ignores a snapshot for a stock deselected while it was in flight', () => {
    client.setSymbols(['TCS']);
    client.start();
    latest().open();
    client.setSymbols([]);

    latest().receive({ type: 'snapshot', ts: 1, quotes: [makeQuote('TCS')] });

    expect(store.getField('TCS', 'ltp')).toBeUndefined();
  });

  it('stops watching symbols the server does not know and reports them', () => {
    const rejected = vi.fn();
    client.onSymbolsRejected(rejected);
    client.setSymbols(['TCS', 'GONE', 'INFY']);
    client.start();
    latest().open();
    latest().receive({ type: 'snapshot', ts: 1, quotes: [makeQuote('TCS'), makeQuote('INFY')] });

    latest().receive({
      type: 'error',
      code: 'UNKNOWN_SYMBOL',
      message: 'Unknown symbols ignored: GONE',
      symbols: ['GONE', 'NEVER_ASKED_FOR'],
    });

    expect(rejected).toHaveBeenCalledTimes(1);
    expect(rejected).toHaveBeenCalledWith(['GONE']);

    // It is not asked for again after a reconnect.
    latest().drop();
    vi.advanceTimersByTime(700);
    latest().open();
    expect(latest().sent).toEqual([{ event: 'subscribe', data: { symbols: ['TCS', 'INFY'] } }]);
  });

  it('reconnects with backoff and re-subscribes to the current selection', () => {
    client.setSymbols(['TCS']);
    client.start();
    latest().open();
    client.setSymbols(['TCS', 'ITC']);

    latest().drop();
    expect(client.getStatus()).toBe('offline');
    expect(FakeSocket.instances).toHaveLength(1);

    vi.advanceTimersByTime(700); // first retry: 500 ms + up to 30% jitter
    expect(FakeSocket.instances).toHaveLength(2);
    expect(client.getStatus()).toBe('connecting');

    latest().drop(); // still down: the next wait is longer
    vi.advanceTimersByTime(700);
    expect(FakeSocket.instances).toHaveLength(2);
    vi.advanceTimersByTime(700);
    expect(FakeSocket.instances).toHaveLength(3);

    latest().open();
    expect(client.getStatus()).toBe('live');
    expect(latest().sent).toEqual([{ event: 'subscribe', data: { symbols: ['TCS', 'ITC'] } }]);
  });

  it('notifies status listeners and stops retrying after stop()', () => {
    const listener = vi.fn();
    client.subscribeStatus(listener);
    client.start();
    latest().open();
    expect(listener).toHaveBeenCalledTimes(2); // connecting, live

    client.stop();
    expect(client.getStatus()).toBe('offline');
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.instances).toHaveLength(1);
  });
});
