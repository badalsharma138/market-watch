import { useSyncExternalStore } from 'react';
import { quoteStore } from '../lib/market';

const subscribe = (onChange: () => void) => quoteStore.subscribeTick(onChange);

/** The last tick time rounded down to a whole second, in epoch milliseconds. */
function getSnapshot(): number | undefined {
  const at = quoteStore.getLastTickAt();
  return at === undefined ? undefined : Math.floor(at / 1000) * 1000;
}

/**
 * Time of the latest data on screen, with one-second resolution.
 *
 * Ticks arrive several times a second, but the header clock only shows
 * seconds. Rounding inside `getSnapshot` means the clock re-renders once a
 * second instead of on every tick: subscribe to what you display, no more.
 */
export function useLastTickSecond(): number | undefined {
  return useSyncExternalStore(subscribe, getSnapshot);
}
