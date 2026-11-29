import { useSyncExternalStore } from 'react';
import { marketClient } from '../lib/market';
import type { ConnectionStatus } from '../lib/marketClient';

/** Re-renders the calling component whenever the connection status changes. */
export function useConnectionStatus(): ConnectionStatus {
  return useSyncExternalStore(marketClient.subscribeStatus, marketClient.getStatus);
}
