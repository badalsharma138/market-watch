import { registerAs } from '@nestjs/config';

/**
 * Everything that can be tuned without touching code lives here.
 * Values come from environment variables (see `.env.example`), are parsed
 * once at start-up and clamped to a safe range, so the rest of the code can
 * trust them.
 */
export interface MarketConfig {
  /** HTTP + WebSocket port. */
  port: number;
  /** Allowed browser origin(s) for the REST API. `*` allows any. */
  corsOrigin: string;
  /** N: how many stocks the simulator generates. */
  stockCount: number;
  /** How often prices move, in milliseconds. */
  tickIntervalMs: number;
  /** Share of stocks (0..1) whose price moves on each tick. */
  updateRatio: number;
  /** Upper bound on symbols one connection may watch. */
  maxSubscriptionsPerClient: number;
  /** How often idle connections are probed with a ping. */
  heartbeatIntervalMs: number;
  /** A client holding more unsent bytes than this is treated as slow. */
  maxBufferedBytes: number;
}

export const TICK_INTERVAL_RANGE = { min: 20, max: 60_000 } as const;
export const UPDATE_RATIO_RANGE = { min: 0.01, max: 1 } as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Environment variable ${name} must be a number, got "${raw}"`);
  }
  return clamp(parsed, min, max);
}

export const marketConfig = registerAs('market', (): MarketConfig => ({
  port: Math.round(readNumber('PORT', 3000, 1, 65_535)),
  corsOrigin: process.env.CORS_ORIGIN?.trim() || '*',
  stockCount: Math.round(readNumber('STOCK_COUNT', 50, 1, 20_000)),
  tickIntervalMs: Math.round(
    readNumber('TICK_INTERVAL_MS', 250, TICK_INTERVAL_RANGE.min, TICK_INTERVAL_RANGE.max),
  ),
  updateRatio: readNumber('UPDATE_RATIO', 0.4, UPDATE_RATIO_RANGE.min, UPDATE_RATIO_RANGE.max),
  maxSubscriptionsPerClient: Math.round(readNumber('MAX_SUBSCRIPTIONS_PER_CLIENT', 200, 1, 20_000)),
  heartbeatIntervalMs: Math.round(readNumber('HEARTBEAT_INTERVAL_MS', 30_000, 1_000, 600_000)),
  maxBufferedBytes: Math.round(readNumber('MAX_BUFFERED_BYTES', 1_048_576, 16_384, 134_217_728)),
}));
