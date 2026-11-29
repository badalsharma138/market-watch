import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { Observable, Subject } from 'rxjs';
import { marketConfig, TICK_INTERVAL_RANGE, UPDATE_RATIO_RANGE } from '../config/market.config.js';
import type { LiveQuoteField, Quote, QuoteDelta, TickBatch } from './market.types.js';
import { CIRCUIT_LIMIT, clamp, round2, roundToTick, TICK_SIZE, type Rng } from './price-math.js';
import { StockCatalogService } from './stock-catalog.service.js';
import type { StockSeed } from './stock-seeds.js';

/** Typical size of one price move, as a fraction of the price. */
const VOLATILITY = 0.0012;
/**
 * Gentle pull back towards each stock's starting price. Without it a random
 * walk drifts without limit; with it prices wander within roughly +/-1.5%
 * of where they started, which looks like an ordinary trading session.
 */
const MEAN_REVERSION = 0.002;

export interface SimulatorSettings {
  tickIntervalMs: number;
  updateRatio: number;
}

/**
 * Generates the market.
 *
 * It owns the current quote of every stock and, on a timer, moves a random
 * subset of them. Each tick is published once on `ticks$` as a list of
 * deltas. The simulator knows nothing about WebSockets or who is watching:
 * the gateway listens to `ticks$` and decides who receives what.
 */
@Injectable()
export class MarketSimulatorService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(MarketSimulatorService.name);
  private readonly quotes = new Map<string, Quote>();
  /** Quotes in a fixed order, used to pick random stocks without allocating. */
  private readonly order: Quote[] = [];
  /** symbol -> the price each stock tends to return to. */
  private readonly anchors = new Map<string, number>();
  private readonly tickSubject = new Subject<TickBatch>();
  private timer: NodeJS.Timeout | undefined;
  private tickIntervalMs: number;
  private updateRatio: number;
  private tickCount = 0;

  /** Source of randomness. Tests replace it with a seeded generator. */
  rng: Rng = Math.random;

  /** One event per tick, carrying every quote that changed. */
  readonly ticks$: Observable<TickBatch> = this.tickSubject.asObservable();

  constructor(
    @Inject(marketConfig.KEY) config: ConfigType<typeof marketConfig>,
    catalog: StockCatalogService,
  ) {
    this.tickIntervalMs = config.tickIntervalMs;
    this.updateRatio = config.updateRatio;

    const now = Date.now();
    for (const seed of catalog.getSeeds()) {
      const quote = createInitialQuote(seed, now, this.rng);
      this.quotes.set(quote.symbol, quote);
      this.order.push(quote);
      this.anchors.set(quote.symbol, quote.ltp);
    }
  }

  onApplicationBootstrap(): void {
    this.start();
    this.logger.log(
      `Simulating ${this.order.length} stocks, tick every ${this.tickIntervalMs} ms, ` +
        `${Math.round(this.updateRatio * 100)}% of stocks move per tick`,
    );
  }

  onModuleDestroy(): void {
    this.stop();
    this.tickSubject.complete();
  }

  start(): void {
    this.stop();
    this.timer = setInterval(() => this.tick(), this.tickIntervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  getSettings(): SimulatorSettings {
    return {
      tickIntervalMs: this.tickIntervalMs,
      updateRatio: this.updateRatio,
    };
  }

  /** Changes the pace at runtime; the timer restarts with the new interval. */
  updateSettings(changes: Partial<SimulatorSettings>): SimulatorSettings {
    if (changes.updateRatio !== undefined) {
      this.updateRatio = clamp(changes.updateRatio, UPDATE_RATIO_RANGE.min, UPDATE_RATIO_RANGE.max);
    }
    if (changes.tickIntervalMs !== undefined) {
      this.tickIntervalMs = Math.round(
        clamp(changes.tickIntervalMs, TICK_INTERVAL_RANGE.min, TICK_INTERVAL_RANGE.max),
      );
      if (this.timer) this.start();
    }
    return this.getSettings();
  }

  get ticksGenerated(): number {
    return this.tickCount;
  }

  /** The live quote object. Callers must treat it as read-only. */
  getQuote(symbol: string): Readonly<Quote> | undefined {
    return this.quotes.get(symbol);
  }

  /**
   * Advances the market by one step and publishes what changed.
   * Public so tests (and the timer) can drive it directly.
   */
  tick(now: number = Date.now()): TickBatch {
    const total = this.order.length;
    const moving = Math.max(1, Math.round(total * this.updateRatio));
    const deltas: QuoteDelta[] = [];

    // Partial Fisher-Yates shuffle: after the loop the first `moving` slots
    // hold a uniformly random selection, picked in O(moving), not O(total).
    for (let i = 0; i < moving; i++) {
      const j = i + Math.floor(this.rng() * (total - i));
      const picked = this.order[j];
      this.order[j] = this.order[i];
      this.order[i] = picked;

      const delta = this.advance(picked, now);
      if (delta) deltas.push(delta);
    }

    this.tickCount++;
    const batch: TickBatch = { ts: now, deltas };
    this.tickSubject.next(batch);
    return batch;
  }

  /** Applies one simulated trade to a quote and returns the changed fields. */
  private advance(quote: Quote, now: number): QuoteDelta | undefined {
    const delta: QuoteDelta = { symbol: quote.symbol };
    let changed = false;

    // Writes a field only when its value really differs, and records it in
    // the delta. Unchanged fields never leave the server.
    const set = (field: LiveQuoteField, value: number): void => {
      if (quote[field] === value) return;
      quote[field] = value;
      delta[field] = value;
      changed = true;
    };

    // Sum of three uniforms is roughly bell-shaped, centred on 0, in [-1, 1].
    const shock = (this.rng() + this.rng() + this.rng() - 1.5) / 1.5;
    const anchor = this.anchors.get(quote.symbol) ?? quote.prevClose;
    const pull = ((anchor - quote.ltp) / anchor) * MEAN_REVERSION;
    const ltp = clamp(
      roundToTick(quote.ltp * (1 + shock * VOLATILITY + pull)),
      roundToTick(quote.prevClose * (1 - CIRCUIT_LIMIT)),
      roundToTick(quote.prevClose * (1 + CIRCUIT_LIMIT)),
    );

    set('ltp', Math.max(TICK_SIZE, ltp));
    set('change', round2(quote.ltp - quote.prevClose));
    set('changePct', round2((quote.change / quote.prevClose) * 100));
    set('dayHigh', Math.max(quote.dayHigh, quote.ltp));
    set('dayLow', Math.min(quote.dayLow, quote.ltp));
    set('high52w', Math.max(quote.high52w, quote.ltp));
    set('low52w', Math.min(quote.low52w, quote.ltp));

    // Skewed towards small trades, with an occasional large one.
    const tradedQty = 1 + Math.floor(this.rng() * this.rng() * 5000);
    set('volume', quote.volume + tradedQty);
    set('turnover', Math.round(quote.turnover + tradedQty * quote.ltp));
    set('avgPrice', round2(quote.turnover / quote.volume));

    const spreadTicks = 1 + Math.floor(this.rng() * 3);
    set('bid', roundToTick(Math.max(TICK_SIZE, quote.ltp - spreadTicks * TICK_SIZE)));
    set('ask', roundToTick(quote.ltp + spreadTicks * TICK_SIZE));
    set('bidQty', 25 + Math.floor(this.rng() * 4000));
    set('askQty', 25 + Math.floor(this.rng() * 4000));
    set('lastTradeTime', now);

    return changed ? delta : undefined;
  }
}

/** Fills in every field a seed leaves out, so each stock starts consistent. */
export function createInitialQuote(seed: StockSeed, now: number, rng: Rng = Math.random): Quote {
  const ltp = roundToTick(seed.ltp);
  const prevClose = roundToTick(ltp / (1 + seed.changePct / 100));
  const change = round2(ltp - prevClose);
  const openGuess = roundToTick(prevClose * (1 + seed.changePct / 500));

  const dayHigh = roundToTick(seed.dayHigh ?? Math.max(ltp, openGuess) * 1.004);
  const dayLow = roundToTick(seed.dayLow ?? Math.min(ltp, openGuess) * 0.996);
  const open = clamp(openGuess, dayLow, dayHigh);
  const volume = seed.volume ?? 500_000 + Math.floor(rng() * 9_500_000);
  const avgPrice = round2((dayHigh + dayLow + ltp) / 3);

  return {
    symbol: seed.symbol,
    company: seed.company,
    ltp,
    change,
    changePct: round2((change / prevClose) * 100),
    open,
    prevClose,
    dayHigh: Math.max(dayHigh, ltp),
    dayLow: Math.min(dayLow, ltp),
    volume,
    high52w: roundToTick(seed.high52w ?? Math.max(dayHigh, ltp * 1.18)),
    low52w: roundToTick(seed.low52w ?? Math.min(dayLow, ltp * 0.78)),
    bid: roundToTick(ltp - TICK_SIZE),
    bidQty: 25 + Math.floor(rng() * 4000),
    ask: roundToTick(ltp + TICK_SIZE),
    askQty: 25 + Math.floor(rng() * 4000),
    avgPrice,
    turnover: Math.round(volume * avgPrice),
    lastTradeTime: now,
  };
}
