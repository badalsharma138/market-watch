import { Inject, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { WebSocket } from 'ws';
import { marketConfig } from '../config/market.config.js';
import { MarketSimulatorService } from './market-simulator.service.js';
import type { ErrorCode, Quote, ServerMessage, TickBatch } from './market.types.js';
import { StockCatalogService } from './stock-catalog.service.js';
import { SubscriptionRegistry } from './subscription-registry.js';

/** `WebSocket.OPEN`. Declared here so `ws` is only needed for its types. */
const OPEN = 1;
/** Hard cap on symbols in one request, whatever the per-client limit is. */
const MAX_SYMBOLS_PER_REQUEST = 5_000;
const MAX_SYMBOL_LENGTH = 32;

/** Per-connection bookkeeping that is not about subscriptions. */
interface ClientState {
  id: number;
  /** Set to false before each ping; a pong flips it back. */
  alive: boolean;
  /** True when ticks were skipped because the client could not keep up. */
  needsResync: boolean;
}

export interface GatewayStats {
  clients: number;
  subscriptions: number;
  activeSymbols: number;
  messagesSent: number;
  framesSkipped: number;
  resyncs: number;
}

/**
 * The real-time endpoint: `ws://host:port/ws`.
 *
 * Protocol (JSON text frames):
 *   client -> server  { "event": "subscribe",   "data": { "symbols": ["TCS"] } }
 *   client -> server  { "event": "unsubscribe", "data": { "symbols": ["TCS"] } }
 *   server -> client  { "type": "snapshot", "ts": 0, "quotes":  [ ...full quotes ] }
 *   server -> client  { "type": "tick",     "ts": 0, "updates": [ ...changed fields ] }
 *   server -> client  { "type": "error", "code": "...", "message": "..." }
 *
 * A client gets a snapshot for what it subscribes to, then only deltas for
 * those symbols, at most one frame per tick.
 */
@WebSocketGateway({ path: '/ws' })
export class MarketGateway
  implements
    OnGatewayConnection<WebSocket>,
    OnGatewayDisconnect<WebSocket>,
    OnModuleInit,
    OnModuleDestroy
{
  private readonly logger = new Logger(MarketGateway.name);
  private readonly registry = new SubscriptionRegistry<WebSocket>();
  private readonly states = new Map<WebSocket, ClientState>();
  /** Reused on every tick: client -> the JSON fragments it should receive. */
  private readonly outbox = new Map<WebSocket, string[]>();

  private tickSubscription: Subscription | undefined;
  private heartbeat: NodeJS.Timeout | undefined;
  private nextClientId = 1;
  private messagesSent = 0;
  private framesSkipped = 0;
  private resyncs = 0;

  constructor(
    @Inject(marketConfig.KEY)
    private readonly config: ConfigType<typeof marketConfig>,
    private readonly simulator: MarketSimulatorService,
    private readonly catalog: StockCatalogService,
  ) {}

  onModuleInit(): void {
    this.tickSubscription = this.simulator.ticks$.subscribe((batch) => this.broadcast(batch));
    this.heartbeat = setInterval(() => this.checkConnections(), this.config.heartbeatIntervalMs);
  }

  onModuleDestroy(): void {
    this.tickSubscription?.unsubscribe();
    if (this.heartbeat) clearInterval(this.heartbeat);
  }

  /* ---------------------------------------------------------------- */
  /* Connection lifecycle                                              */
  /* ---------------------------------------------------------------- */

  handleConnection(client: WebSocket): void {
    const state: ClientState = {
      id: this.nextClientId++,
      alive: true,
      needsResync: false,
    };
    this.states.set(client, state);
    this.registry.addClient(client);

    client.on('pong', () => {
      state.alive = true;
    });
    // Without a listener an 'error' event on a socket would crash the process.
    client.on('error', (error) => {
      this.logger.warn(`Client #${state.id} socket error: ${error.message}`);
    });

    this.logger.debug(`Client #${state.id} connected (${this.registry.clientCount} online)`);
  }

  handleDisconnect(client: WebSocket): void {
    const state = this.states.get(client);
    // Removing the client drops all of its subscriptions in one go, so a
    // closed tab never leaves work behind for the broadcaster.
    this.registry.removeClient(client);
    this.states.delete(client);
    this.outbox.delete(client);
    this.logger.debug(
      `Client #${state?.id ?? '?'} disconnected (${this.registry.clientCount} online)`,
    );
  }

  /* ---------------------------------------------------------------- */
  /* Messages from the browser                                         */
  /* ---------------------------------------------------------------- */

  @SubscribeMessage('subscribe')
  onSubscribe(@ConnectedSocket() client: WebSocket, @MessageBody() body: unknown): void {
    const requested = parseSymbols(body);
    if (!requested) {
      this.sendError(client, 'BAD_REQUEST', 'Expected { symbols: string[] }');
      return;
    }

    const known: string[] = [];
    const unknown: string[] = [];
    for (const symbol of requested) {
      (this.catalog.has(symbol) ? known : unknown).push(symbol);
    }
    if (unknown.length > 0) {
      // The list travels as data as well as text, so a client can drop
      // those symbols from its selection without parsing the message.
      this.send(client, {
        type: 'error',
        code: 'UNKNOWN_SYMBOL',
        message: `Unknown symbols ignored: ${unknown.slice(0, 20).join(', ')}`,
        symbols: unknown,
      });
    }

    const current = this.registry.symbolsOf(client);
    const additions = known.filter((symbol) => !current.has(symbol));
    const limit = this.config.maxSubscriptionsPerClient;
    if (current.size + additions.length > limit) {
      this.sendError(
        client,
        'SUBSCRIPTION_LIMIT',
        `A connection may watch at most ${limit} symbols`,
      );
      return;
    }

    this.registry.subscribe(client, additions);
    // Reply with the full current state of everything that was asked for.
    // Re-sending symbols the client already had makes the request idempotent,
    // which is exactly what a reconnecting browser needs.
    this.sendSnapshot(client, known);
  }

  @SubscribeMessage('unsubscribe')
  onUnsubscribe(@ConnectedSocket() client: WebSocket, @MessageBody() body: unknown): void {
    const requested = parseSymbols(body);
    if (!requested) {
      this.sendError(client, 'BAD_REQUEST', 'Expected { symbols: string[] }');
      return;
    }
    this.registry.unsubscribe(client, requested);
  }

  /* ---------------------------------------------------------------- */
  /* Fan-out                                                           */
  /* ---------------------------------------------------------------- */

  /**
   * Delivers one tick to everyone who cares about it.
   *
   * Cost is proportional to the number of (changed symbol, watcher) pairs,
   * not to clients x symbols:
   *   1. symbols nobody watches are skipped before any work is done;
   *   2. each delta is serialised to JSON once and that string is shared by
   *      all of its watchers;
   *   3. each client receives a single frame per tick, built by joining the
   *      strings it is owed.
   */
  private broadcast(batch: TickBatch): void {
    if (this.registry.subscriptionCount === 0) return;

    const outbox = this.outbox;
    for (const delta of batch.deltas) {
      const watchers = this.registry.subscribersOf(delta.symbol);
      if (!watchers) continue;

      const json = JSON.stringify(delta);
      for (const client of watchers) {
        const pending = outbox.get(client);
        if (pending) pending.push(json);
        else outbox.set(client, [json]);
      }
    }

    const head = `{"type":"tick","ts":${batch.ts},"updates":[`;
    for (const [client, fragments] of outbox) {
      this.deliver(client, head + fragments.join(',') + ']}');
    }
    outbox.clear();
  }

  /**
   * Sends a tick frame unless the client is falling behind.
   *
   * A slow consumer (bad network, backgrounded tab) lets unsent bytes pile
   * up in the socket buffer. Queuing every tick for it would grow memory
   * without limit and deliver stale prices late. Instead its ticks are
   * dropped while it is congested, and once the buffer drains it gets one
   * fresh snapshot. Market data is "latest value wins", so nothing is lost.
   */
  private deliver(client: WebSocket, frame: string): void {
    if (client.readyState !== OPEN) return;
    const state = this.states.get(client);
    if (!state) return;

    if (client.bufferedAmount > this.config.maxBufferedBytes) {
      state.needsResync = true;
      this.framesSkipped++;
      return;
    }

    if (state.needsResync) {
      state.needsResync = false;
      this.resyncs++;
      // The snapshot already contains this tick's values.
      this.sendSnapshot(client, this.registry.symbolsOf(client));
      return;
    }

    client.send(frame);
    this.messagesSent++;
  }

  private sendSnapshot(client: WebSocket, symbols: Iterable<string>): void {
    const quotes: Readonly<Quote>[] = [];
    for (const symbol of symbols) {
      const quote = this.simulator.getQuote(symbol);
      if (quote) quotes.push(quote);
    }
    this.send(client, { type: 'snapshot', ts: Date.now(), quotes: quotes as Quote[] });
  }

  private sendError(client: WebSocket, code: ErrorCode, message: string): void {
    this.send(client, { type: 'error', code, message });
  }

  private send(client: WebSocket, message: ServerMessage): void {
    if (client.readyState !== OPEN) return;
    client.send(JSON.stringify(message));
    this.messagesSent++;
  }

  /* ---------------------------------------------------------------- */
  /* Housekeeping                                                      */
  /* ---------------------------------------------------------------- */

  /**
   * Drops connections that vanished without a close frame (phone went out
   * of range, laptop lid closed). Anyone who did not answer the previous
   * ping is terminated, which triggers `handleDisconnect` and frees their
   * subscriptions.
   */
  private checkConnections(): void {
    for (const [client, state] of this.states) {
      if (!state.alive) {
        client.terminate();
        continue;
      }
      state.alive = false;
      if (client.readyState === OPEN) client.ping();
    }
  }

  getStats(): GatewayStats {
    return {
      clients: this.registry.clientCount,
      subscriptions: this.registry.subscriptionCount,
      activeSymbols: this.registry.activeSymbolCount,
      messagesSent: this.messagesSent,
      framesSkipped: this.framesSkipped,
      resyncs: this.resyncs,
    };
  }
}

/**
 * Validates an incoming payload. Never trust what a socket sends: this
 * returns a clean, de-duplicated list of symbols, or `undefined` when the
 * shape is wrong.
 */
export function parseSymbols(body: unknown): string[] | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { symbols } = body as { symbols?: unknown };
  if (!Array.isArray(symbols) || symbols.length > MAX_SYMBOLS_PER_REQUEST) {
    return undefined;
  }

  const unique = new Set<string>();
  for (const item of symbols) {
    if (typeof item !== 'string') return undefined;
    const symbol = item.trim().toUpperCase();
    if (symbol.length === 0 || symbol.length > MAX_SYMBOL_LENGTH) return undefined;
    unique.add(symbol);
  }
  return [...unique];
}
