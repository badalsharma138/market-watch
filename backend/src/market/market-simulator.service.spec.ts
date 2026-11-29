import type { MarketConfig } from '../config/market.config.js';
import { MarketSimulatorService } from './market-simulator.service.js';
import type { LiveQuoteField, Quote, TickBatch } from './market.types.js';
import { CIRCUIT_LIMIT, seededRng } from './price-math.js';
import { StockCatalogService } from './stock-catalog.service.js';

function createSimulator(overrides: Partial<MarketConfig> = {}) {
  const config: MarketConfig = {
    port: 0,
    corsOrigin: '*',
    stockCount: 20,
    tickIntervalMs: 1000,
    updateRatio: 0.5,
    maxSubscriptionsPerClient: 100,
    heartbeatIntervalMs: 30_000,
    maxBufferedBytes: 1_048_576,
    ...overrides,
  };
  const catalog = new StockCatalogService(config);
  const simulator = new MarketSimulatorService(config, catalog);
  simulator.rng = seededRng(42);
  return { simulator, catalog };
}

describe('MarketSimulatorService', () => {
  it('simulates exactly N stocks, generating extra ones beyond the seed list', () => {
    const { catalog, simulator } = createSimulator({ stockCount: 120 });

    expect(catalog.size).toBe(120);
    expect(new Set(catalog.list().map((s) => s.symbol)).size).toBe(120);
    expect(simulator.getQuote('RELIANCE')).toBeDefined();
    expect(simulator.getQuote('SIM0120')).toBeDefined();
  });

  it('starts with the values from the reference design', () => {
    const { simulator } = createSimulator();

    expect(simulator.getQuote('RELIANCE')).toMatchObject({
      company: 'Reliance Industries',
      ltp: 1425.6,
      changePct: 2.35,
      dayHigh: 1430,
      dayLow: 1398.2,
      volume: 12_500_000,
      high52w: 1620,
      low52w: 1210.3,
    });
  });

  it('moves the configured share of stocks on each tick', () => {
    const { simulator } = createSimulator({ stockCount: 40, updateRatio: 0.25 });

    const batch = simulator.tick(1_000);

    expect(batch.ts).toBe(1_000);
    expect(batch.deltas).toHaveLength(10);
    expect(new Set(batch.deltas.map((d) => d.symbol)).size).toBe(10);
  });

  it('puts only changed fields in a delta, and they match the stored quote', () => {
    const { simulator } = createSimulator();
    const before = new Map<string, Quote>();
    for (const symbol of ['RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ITC']) {
      before.set(symbol, { ...simulator.getQuote(symbol)! });
    }

    for (let i = 0; i < 20; i++) {
      const batch = simulator.tick(2_000 + i);
      for (const delta of batch.deltas) {
        const previous = before.get(delta.symbol);
        const current = simulator.getQuote(delta.symbol)!;
        const { symbol: _symbol, ...fields } = delta;

        expect(Object.keys(fields).length).toBeGreaterThan(0);
        for (const [field, value] of Object.entries(fields)) {
          expect(current[field as LiveQuoteField]).toBe(value);
          if (previous) {
            expect(previous[field as LiveQuoteField]).not.toBe(value);
          }
        }
        if (previous) before.set(delta.symbol, { ...current });
      }
    }
  });

  it('keeps prices on the tick size and inside the circuit limits', () => {
    const { simulator, catalog } = createSimulator();

    for (let i = 0; i < 500; i++) simulator.tick(i);

    for (const { symbol } of catalog.list()) {
      const quote = simulator.getQuote(symbol)!;
      const paise = Math.round(quote.ltp * 100);
      expect(paise % 5).toBe(0);
      expect(quote.ltp).toBeGreaterThanOrEqual(quote.prevClose * (1 - CIRCUIT_LIMIT) - 0.05);
      expect(quote.ltp).toBeLessThanOrEqual(quote.prevClose * (1 + CIRCUIT_LIMIT) + 0.05);
      expect(quote.dayHigh).toBeGreaterThanOrEqual(quote.ltp);
      expect(quote.dayLow).toBeLessThanOrEqual(quote.ltp);
      expect(quote.bid).toBeLessThan(quote.ask);
    }
  });

  it('publishes every tick on ticks$', () => {
    const { simulator } = createSimulator();
    const received: TickBatch[] = [];
    const subscription = simulator.ticks$.subscribe((batch) => received.push(batch));

    simulator.tick(1);
    simulator.tick(2);
    subscription.unsubscribe();
    simulator.tick(3);

    expect(received.map((batch) => batch.ts)).toEqual([1, 2]);
    expect(simulator.ticksGenerated).toBe(3);
  });

  it('ticks on a timer at the configured interval, adjustable at runtime', () => {
    vi.useFakeTimers();
    try {
      const { simulator } = createSimulator({ tickIntervalMs: 100 });
      simulator.start();

      vi.advanceTimersByTime(1_000);
      expect(simulator.ticksGenerated).toBe(10);

      expect(simulator.updateSettings({ tickIntervalMs: 50 })).toEqual({
        tickIntervalMs: 50,
        updateRatio: 0.5,
      });
      vi.advanceTimersByTime(1_000);
      expect(simulator.ticksGenerated).toBe(30);

      simulator.stop();
      vi.advanceTimersByTime(1_000);
      expect(simulator.ticksGenerated).toBe(30);
    } finally {
      vi.useRealTimers();
    }
  });
});
