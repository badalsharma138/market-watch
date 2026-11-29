/** Smallest price step on the simulated exchange, in rupees. */
export const TICK_SIZE = 0.05;
const TICKS_PER_RUPEE = 20;

/** A price may move at most this far from the previous close in one day. */
export const CIRCUIT_LIMIT = 0.1;

/** Rounds to two decimals without accumulating floating-point noise. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Snaps a price to the exchange tick size (multiples of 0.05). */
export function roundToTick(price: number): number {
  return Math.round(price * TICKS_PER_RUPEE) / TICKS_PER_RUPEE;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A function returning a number in [0, 1), like `Math.random`. */
export type Rng = () => number;

/**
 * Small deterministic generator (mulberry32). The simulator uses
 * `Math.random` in production; tests pass a seeded one for repeatable runs.
 */
export function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
