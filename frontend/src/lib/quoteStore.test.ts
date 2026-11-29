import type { Quote } from '../types/market';
import { QuoteStore } from './quoteStore';

function quote(symbol: string, overrides: Partial<Quote> = {}): Quote {
  return {
    symbol,
    company: `${symbol} Ltd`,
    ltp: 100,
    change: 1,
    changePct: 1,
    open: 99,
    prevClose: 99,
    dayHigh: 101,
    dayLow: 98,
    volume: 1_000,
    high52w: 150,
    low52w: 50,
    bid: 99.95,
    bidQty: 10,
    ask: 100.05,
    askQty: 10,
    avgPrice: 100,
    turnover: 100_000,
    lastTradeTime: 1,
    ...overrides,
  };
}

/** A store whose "next frame" only happens when the test says so. */
function createStore() {
  let scheduled: (() => void) | undefined;
  const store = new QuoteStore((callback) => {
    scheduled = callback;
  });
  const runFrame = () => {
    const callback = scheduled;
    scheduled = undefined;
    callback?.();
  };
  return { store, runFrame, hasFrame: () => scheduled !== undefined };
}

describe('QuoteStore', () => {
  it('notifies only the cell whose value changed', () => {
    const { store, runFrame } = createStore();
    store.applySnapshot([quote('TCS'), quote('INFY')]);

    const tcsLtp = vi.fn();
    const tcsVolume = vi.fn();
    const infyLtp = vi.fn();
    store.subscribeCell('TCS', 'ltp', tcsLtp);
    store.subscribeCell('TCS', 'volume', tcsVolume);
    store.subscribeCell('INFY', 'ltp', infyLtp);

    store.queueUpdates([{ symbol: 'TCS', ltp: 101 }]);
    runFrame();

    expect(tcsLtp).toHaveBeenCalledTimes(1);
    expect(tcsVolume).not.toHaveBeenCalled();
    expect(infyLtp).not.toHaveBeenCalled();
    expect(store.getField('TCS', 'ltp')).toBe(101);
  });

  it('does not notify when an update repeats the current value', () => {
    const { store, runFrame } = createStore();
    store.applySnapshot([quote('TCS', { ltp: 100 })]);
    const listener = vi.fn();
    store.subscribeCell('TCS', 'ltp', listener);

    store.queueUpdates([{ symbol: 'TCS', ltp: 100 }]);
    runFrame();

    expect(listener).not.toHaveBeenCalled();
  });

  it('merges updates within a frame and applies them once', () => {
    const { store, runFrame, hasFrame } = createStore();
    store.applySnapshot([quote('TCS')]);
    const ltp = vi.fn();
    const volume = vi.fn();
    store.subscribeCell('TCS', 'ltp', ltp);
    store.subscribeCell('TCS', 'volume', volume);

    store.queueUpdates([{ symbol: 'TCS', ltp: 101 }], 10);
    store.queueUpdates([{ symbol: 'TCS', ltp: 102, volume: 2_000 }], 20);
    store.queueUpdates([{ symbol: 'TCS', ltp: 103 }], 30);

    // Nothing is visible until the frame runs.
    expect(store.getField('TCS', 'ltp')).toBe(100);
    expect(hasFrame()).toBe(true);

    runFrame();

    expect(ltp).toHaveBeenCalledTimes(1);
    expect(volume).toHaveBeenCalledTimes(1);
    expect(store.getField('TCS', 'ltp')).toBe(103);
    expect(store.getField('TCS', 'volume')).toBe(2_000);
    expect(store.getLastTickAt()).toBe(30);
  });

  it('ignores updates for stocks that are not being watched', () => {
    const { store, runFrame } = createStore();
    store.applySnapshot([quote('TCS')]);

    store.queueUpdates([{ symbol: 'WIPRO', ltp: 5 }]);
    runFrame();

    expect(store.getField('WIPRO', 'ltp')).toBeUndefined();
  });

  it('applies queued updates before a snapshot, so the snapshot wins', () => {
    const { store } = createStore();
    store.applySnapshot([quote('TCS', { ltp: 100 })]);

    store.queueUpdates([{ symbol: 'TCS', ltp: 101 }]);
    store.applySnapshot([quote('TCS', { ltp: 105 })]);

    expect(store.getField('TCS', 'ltp')).toBe(105);
  });

  it('notifies every cell of a stock when it arrives and when it is removed', () => {
    const { store, runFrame } = createStore();
    const ltp = vi.fn();
    const volume = vi.fn();
    store.subscribeCell('TCS', 'ltp', ltp);
    store.subscribeCell('TCS', 'volume', volume);

    store.applySnapshot([quote('TCS')]);
    expect(ltp).toHaveBeenCalledTimes(1);
    expect(volume).toHaveBeenCalledTimes(1);

    store.queueUpdates([{ symbol: 'TCS', ltp: 500 }]);
    store.remove(['TCS']);
    runFrame();

    expect(ltp).toHaveBeenCalledTimes(2);
    expect(store.getField('TCS', 'ltp')).toBeUndefined();
  });

  it('stops notifying after unsubscribe', () => {
    const { store, runFrame } = createStore();
    store.applySnapshot([quote('TCS')]);
    const listener = vi.fn();
    const unsubscribe = store.subscribeCell('TCS', 'ltp', listener);

    unsubscribe();
    store.queueUpdates([{ symbol: 'TCS', ltp: 101 }]);
    runFrame();

    expect(listener).not.toHaveBeenCalled();
  });

  it('tells tick listeners when a new tick has been applied', () => {
    const { store, runFrame } = createStore();
    store.applySnapshot([quote('TCS')]);
    const listener = vi.fn();
    store.subscribeTick(listener);

    store.queueUpdates([{ symbol: 'TCS', ltp: 101 }], 1234);
    expect(listener).not.toHaveBeenCalled();
    runFrame();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getLastTickAt()).toBe(1234);
  });
});
