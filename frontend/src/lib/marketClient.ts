import type { ClientMessage, ServerMessage } from '../types/market';
import type { QuoteStore } from './quoteStore';

export type ConnectionStatus = 'connecting' | 'live' | 'offline';

type Listener = () => void;
type RejectionListener = (symbols: readonly string[]) => void;

const INITIAL_RETRY_MS = 500;
const MAX_RETRY_MS = 10_000;

/**
 * Owns the WebSocket connection.
 *
 * Like the store, this lives outside React: a socket is a long-lived
 * resource that should not be created or torn down because a component
 * re-rendered. React only tells it *what* to watch (`setSymbols`) and reads
 * its status.
 *
 * Responsibilities:
 *  - connect, and reconnect with exponential backoff when the link drops;
 *  - remember the desired symbols, and re-subscribe after a reconnect;
 *  - send only the difference when the selection changes;
 *  - hand incoming data to the QuoteStore.
 */
export class MarketClient {
  private readonly url: string;
  private readonly store: QuoteStore;
  private socket: WebSocket | null = null;
  private readonly desired = new Set<string>();
  private status: ConnectionStatus = 'offline';
  private readonly statusListeners = new Set<Listener>();
  private readonly rejectionListeners = new Set<RejectionListener>();
  private retryDelay = INITIAL_RETRY_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private started = false;

  constructor(url: string, store: QuoteStore) {
    this.url = url;
    this.store = store;
  }

  /** Opens the connection and keeps it open until `stop()` is called. */
  start(): void {
    if (this.started) return;
    this.started = true;
    window.addEventListener('online', this.handleOnline);
    this.connect();
  }

  stop(): void {
    this.started = false;
    window.removeEventListener('online', this.handleOnline);
    clearTimeout(this.retryTimer);
    this.closeSocket();
    this.setStatus('offline');
  }

  /** Drops the current connection and opens a fresh one right away. */
  reconnect(): void {
    if (!this.started) return;
    clearTimeout(this.retryTimer);
    this.retryDelay = INITIAL_RETRY_MS;
    this.closeSocket();
    this.connect();
  }

  /**
   * Declares the full list of stocks the user wants to watch. Only the
   * difference from the previous list is sent to the server.
   */
  setSymbols(symbols: readonly string[]): void {
    const next = new Set(symbols);
    const added = symbols.filter((symbol) => !this.desired.has(symbol));
    const removed = [...this.desired].filter((symbol) => !next.has(symbol));

    for (const symbol of added) this.desired.add(symbol);
    for (const symbol of removed) this.desired.delete(symbol);

    if (removed.length > 0) {
      this.send({ event: 'unsubscribe', data: { symbols: removed } });
      this.store.remove(removed);
    }
    if (added.length > 0) {
      this.send({ event: 'subscribe', data: { symbols: added } });
    }
  }

  /** Calls `listener` with symbols the server refused because it does not know them. */
  onSymbolsRejected = (listener: RejectionListener): (() => void) => {
    this.rejectionListeners.add(listener);
    return () => {
      this.rejectionListeners.delete(listener);
    };
  };

  getStatus = (): ConnectionStatus => this.status;

  subscribeStatus = (listener: Listener): (() => void) => {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  };

  /* ---------------------------- internal --------------------------- */

  private connect(): void {
    this.setStatus('connecting');
    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.onopen = () => {
      this.retryDelay = INITIAL_RETRY_MS;
      this.setStatus('live');
      // A new connection starts with no subscriptions on the server, so
      // ask for everything again. The reply is a fresh snapshot.
      if (this.desired.size > 0) {
        this.send({ event: 'subscribe', data: { symbols: [...this.desired] } });
      }
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      this.handleMessage(event.data);
    };

    socket.onclose = () => {
      // Ignore the close event of a socket we already replaced.
      if (this.socket !== socket) return;
      this.socket = null;
      this.setStatus('offline');
      if (this.started) this.scheduleRetry();
    };
  }

  private handleMessage(raw: string): void {
    let message: ServerMessage;
    try {
      message = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }

    switch (message.type) {
      case 'tick':
        this.store.queueUpdates(message.updates, message.ts);
        break;
      case 'snapshot':
        // Keep only stocks still wanted: the user may have deselected one
        // while the snapshot was on its way.
        this.store.applySnapshot(message.quotes.filter((quote) => this.desired.has(quote.symbol)));
        break;
      case 'error':
        if (message.code === 'UNKNOWN_SYMBOL' && message.symbols) {
          this.handleRejected(message.symbols);
        } else {
          console.warn(`[market] ${message.code}: ${message.message}`);
        }
        break;
    }
  }

  /**
   * The server does not know some of the symbols we asked for (a remembered
   * selection can outlive the stock list it came from). Stop asking for
   * them and tell whoever is listening, so the UI can drop them too.
   */
  private handleRejected(symbols: readonly string[]): void {
    const rejected = symbols.filter((symbol) => this.desired.delete(symbol));
    if (rejected.length === 0) return;
    this.store.remove(rejected);
    for (const listener of this.rejectionListeners) listener(rejected);
  }

  private send(message: ClientMessage): void {
    // If we are not connected, nothing is lost: `desired` already holds the
    // new selection and is sent in full when the socket opens.
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  /** Waits a little longer after each failure: 0.5s, 1s, 2s ... up to 10s. */
  private scheduleRetry(): void {
    const jitter = this.retryDelay * 0.3 * Math.random();
    this.retryTimer = setTimeout(() => this.connect(), this.retryDelay + jitter);
    this.retryDelay = Math.min(MAX_RETRY_MS, this.retryDelay * 2);
  }

  private closeSocket(): void {
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.onopen = socket.onmessage = socket.onclose = null;
    socket.close();
  }

  private handleOnline = (): void => {
    if (this.status === 'offline') this.reconnect();
  };

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener();
  }
}
